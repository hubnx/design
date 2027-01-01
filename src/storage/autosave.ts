import { phone } from '@hubnx/phone'
import { reactive, watch } from 'vue'
import { buildDownloadFileName, notifyDownloaded } from '../download/download.ts'
import { handOver } from '../download/hand-over.ts'
import { finished } from '../download/job-count.ts'
import {
  blankPageNotice, endEdits, hasOpenPath, keepOpenPath, keepOpenText, openFigBytes, readAsFig, serializeDocument, UnreadableFileError,
  type Editor, type OpenableFile,
} from '../engine/index.ts'
import { recentPreview } from '../engine/recent-preview.ts'
import { figFontNotice } from '../engine/user-fonts.ts'
import type { Job } from '../jobs.ts'
import { CANNOT_OPEN_FILE, FigTooLargeError, titleFromOpenFile } from '../open-formats.ts'
import { conflictReason, here } from '../place.ts'
import { UpgradeBlocked } from './browser-store.ts'
import { createDesignStore, type DesignStore } from './design-store.ts'

export const AUTOSAVE_DEBOUNCE_MS = 1500
export const AUTOSAVE_MAX_WAIT_MS = 10_000
export type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error'
export type DraftScope = 'hidden' | 'all'

export interface AutosaveState {
  phase: 'loading' | 'ready' | 'failed'
  loadError: string | null; saveError: string | null; openError: string | null
  /** The designs whose file couldn't be saved, each until Retry works or it is dismissed. */
  exportErrors: { id: number; message: string }[]
  id: string | null; title: string; job: Job['slug'] | null
  status: SaveStatus; notice: string | null
  /** Whether what is saved here stays: the browser promised it, or it is the phone app's own files. Null until the first save has asked. */
  persistent: boolean | null
  /** How many files this editor has written. */
  filesSaved: number
}
export interface AutosaveOptions {
  store?: DesignStore; initialTitle?: string; initialJob?: Job['slug'] | null; createId?: () => string
  drafts?: {
    hasHiddenChanges: () => boolean
    /** Apply pending fields to the open design, or return the message to show instead of saving. */
    commitAll: (scope: DraftScope) => string | undefined
  }
}

// The design an export was asked for. Its graph is live while that design is open.
interface FileExport { graph: Editor['graph']; state: { documentName: string } }

const cleanTitle = (name: string) => name.trim() || 'Untitled'

function updateDocumentUrl(id: string) {
  if (typeof window !== 'undefined' && typeof window.history?.replaceState === 'function') {
    window.history.replaceState(null, '', `${window.location?.pathname || '/editor/'}?doc=${encodeURIComponent(id)}`)
  }
}

function listen(target: unknown, event: string, handler: EventListener): () => void {
  if (!target || typeof (target as EventTarget).addEventListener !== 'function') return () => {}
  ;(target as EventTarget).addEventListener(event, handler)
  return () => (target as EventTarget).removeEventListener(event, handler)
}

export function createAutosaveController(editor: Editor, options: AutosaveOptions = {}) {
  const store = options.store ?? createDesignStore()
  const createId = options.createId ?? (() => crypto.randomUUID())
  const initialTitle = cleanTitle(options.initialTitle ?? editor.state.documentName ?? 'Untitled')
  editor.state.documentName = initialTitle

  const notices = reactive<{ design: string | null; fonts?: string }>({ design: null })
  const state = reactive<AutosaveState>({
    phase: 'loading', id: null, title: initialTitle, job: options.initialJob ?? null,
    loadError: null, saveError: null, openError: null, exportErrors: [], status: 'idle', persistent: null, filesSaved: 0,
    get notice() { return [notices.design, notices.fonts].filter(Boolean).join(' ') || null },
  })

  let revision = 0, titleVersion = 0, savedTitleVersion = 0
  let savedSceneVersion = editor.state.sceneVersion
  let disposed = false, forceNextSave = false
  // Whether a design of the person's is on the canvas. A load that failed before one came leaves nothing to save.
  let holdsDesign = false
  const canSave = () => holdsDesign && !disposed && state.phase !== 'loading'
  let persistenceRequested = false
  let urlId: string | null = null
  const runningExports = new Set<FileExport>()
  const failedExports = new Map<number, FileExport>()
  let failures = 0
  let previewing: Promise<void> | null = null
  const replacedGraphs = new Map<Editor['graph'], () => void>()
  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  let maxWaitTimer: ReturnType<typeof setTimeout> | null = null
  // Single serial queue so autosave, Open and Save as file never overlap.
  let queue: Promise<void> = Promise.resolve()
  let queuedSave: Promise<void> | null = null

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(task, task)
    queue = run.then(() => undefined, () => undefined)
    return run
  }
  const hasHiddenChanges = () => options.drafts?.hasHiddenChanges() ?? false
  const isDirty = () => editor.state.sceneVersion !== savedSceneVersion || titleVersion !== savedTitleVersion || hasHiddenChanges()
  // A canvas in the place of a lost one has the page laid out again, which the engine counts as a change of the design.
  let attachedClean = false
  const { setCanvasKit } = editor
  editor.setCanvasKit = (...canvas) => {
    attachedClean = !isDirty()
    try { setCanvasKit(...canvas) } finally {
      if (attachedClean) savedSceneVersion = editor.state.sceneVersion
      attachedClean = false
    }
  }
  // Autosave leaves an open path alone, so the design counts as unsaved until the path is kept.
  function keepPath() {
    try { keepOpenPath(editor) } catch (error) { console.error('design.path.keep_failed', error) }
  }
  // An export's unopened pages live in its graph, so a replaced graph stays until no export, running or failed, needs it.
  function releaseGraphs() {
    for (const [graph, release] of replacedGraphs) {
      if ([...failedExports.values(), ...runningExports].some(item => item.graph === graph)) continue
      replacedGraphs.delete(graph)
      release()
    }
  }
  function forgetExports(match: (item: FileExport, id: number) => boolean) {
    for (const [id, item] of failedExports) if (match(item, id)) failedExports.delete(id)
    state.exportErrors = state.exportErrors.filter(({ id }) => failedExports.has(id))
    releaseGraphs()
  }
  function exportFailed(item: FileExport, event: string, error: unknown, message: string) {
    console.error(event, error)
    return offerExportRetry(item, message)
  }
  /** One alert a design, whatever else fails or opens meanwhile. */
  function offerExportRetry(item: FileExport, message: string) {
    forgetExports(({ graph }) => graph === item.graph)
    failedExports.set(++failures, item)
    state.exportErrors.push({ id: failures, message })
    return false
  }
  function clearTimers() {
    if (debounceTimer !== null) { clearTimeout(debounceTimer); debounceTimer = null }
    if (maxWaitTimer !== null) { clearTimeout(maxWaitTimer); maxWaitTimer = null }
  }

  async function requestPersistence() {
    if (persistenceRequested) return
    persistenceRequested = true
    if (store.lasting) { state.persistent = true; return }
    let kept = false
    try {
      const storage = globalThis.navigator?.storage
      if (storage?.persist) console.info('design.storage.persist', kept = await storage.persist())
    } catch (error) {
      console.error('design.storage.persist_failed', error)
    }
    state.persistent = kept
  }

  function saveFailed(error: unknown) {
    console.error('design.autosave.failed')
    state.status = 'error'
    state.saveError = `Changes haven’t been saved ${here}.` + (error instanceof UpgradeBlocked ? ' ' + error.message : '')
    return false
  }

  function onEdit() {
    if (disposed || attachedClean || state.phase !== 'ready' || !isDirty()) return
    if (state.status !== 'saving') state.status = 'unsaved'
    if (debounceTimer !== null) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => { clearTimers(); void enqueueSave() }, AUTOSAVE_DEBOUNCE_MS)
    if (maxWaitTimer === null) maxWaitTimer = setTimeout(() => { clearTimers(); void enqueueSave() }, AUTOSAVE_MAX_WAIT_MS)
  }

  // Recorded only once it's done: replaceState can throw (Safari allows 100 calls in 30 seconds), and Retry then sets it.
  function showInUrl(id: string) {
    if (urlId === id || disposed) return
    updateDocumentUrl(id)
    urlId = id
  }

  function snapshot() {
    return { graph: editor.graph, page: editor.state.currentPageId, scene: editor.state.sceneVersion, title: titleVersion }
  }

  async function savePreview(id: string, savedRevision: number, saved: ReturnType<typeof snapshot>) {
    const { currentPageId, editingTextId, penState, nodeEditState, pencilState } = editor.state
    if (disposed || state.phase !== 'ready' || state.status !== 'saved' || editor.graph !== saved.graph ||
        currentPageId !== saved.page || editingTextId || penState || nodeEditState || pencilState || editor.isInteractiveEditing()) return
    const png = recentPreview(editor)
    if (png) await store.savePreview(id, savedRevision, png)
  }

  async function writeSnapshot(bytes: Uint8Array, saved: ReturnType<typeof snapshot>): Promise<boolean> {
    const { scene: capturedScene, title: capturedTitle } = saved
    const targetId = state.id ?? createId()
    const name = cleanTitle(state.title)
    try {
      const result = await store.save({ id: targetId, name, job: state.job, bytes, expectedRevision: revision })
      if (result.status === 'conflict') {
        const copyTitle = `${name} (copy)`
        const copyId = createId()
        const copy = await store.save({ id: copyId, name: copyTitle, job: state.job, bytes, expectedRevision: 0 })
        if (copy.status !== 'saved') throw new Error('Couldn’t save a copy.')
        state.id = copyId; revision = copy.meta.revision
        if (titleVersion === capturedTitle) {
          state.title = copyTitle
          editor.state.documentName = copyTitle
        }
        notices.design = `Saved as “${copyTitle}” ${conflictReason}.`
      } else {
        state.id = targetId; revision = result.meta.revision
      }
      showInUrl(state.id)
      savedSceneVersion = capturedScene; savedTitleVersion = capturedTitle
      state.saveError = null
      void requestPersistence()
      if (isDirty()) { state.status = 'unsaved'; void enqueueSave() } else state.status = hasOpenPath(editor) ? 'unsaved' : 'saved'
      const storing: Promise<void> = savePreview(state.id, revision, saved)
        .catch(() => console.error('design.preview.save_failed')).finally(() => { if (previewing === storing) previewing = null })
      previewing = storing
      return true
    } catch (error) {
      return saveFailed(error)
    }
  }

  async function saveDesign(): Promise<boolean> {
    if (disposed) return false
    clearTimers()
    state.status = 'saving'
    try {
      keepOpenText(editor)
      const captured = snapshot()
      const bytes = await serializeDocument(editor)
      // A closing editor lets go of its pictures, so these bytes may lack some.
      return !disposed && await writeSnapshot(bytes, captured)
    } catch (error) {
      return saveFailed(error)
    }
  }

  function keepDrafts(scope: DraftScope) {
    const error = options.drafts?.commitAll(scope)
    if (!error) return true
    // A preview that rolled back can itself have scheduled another autosave.
    clearTimers()
    state.status = 'error'
    state.saveError = error
    return false
  }

  const commitHiddenDrafts = () => keepDrafts('hidden')

  function enqueueSave(force = false): Promise<void> {
    if (!canSave()) return queue
    if (force) forceNextSave = true
    if (queuedSave) return queuedSave
    queuedSave = enqueue(async () => {
      queuedSave = null
      const forced = forceNextSave; forceNextSave = false
      if (!canSave() || !commitHiddenDrafts()) return
      if (forced || isDirty()) await saveDesign()
    })
    return queuedSave
  }

  function markReady(meta: { title?: string; job?: Job['slug'] | null } = {}) {
    if (disposed) return
    if (meta.title !== undefined && titleVersion === 0) { state.title = cleanTitle(meta.title); editor.state.documentName = state.title }
    if (meta.job !== undefined) state.job = meta.job
    savedSceneVersion = editor.state.sceneVersion; savedTitleVersion = titleVersion; state.phase = 'ready'; holdsDesign = true
  }

  // dispose(), markFailed() or a newer load ends the one before it for good, whatever that one still waits for.
  let loads = 0
  function startLoad() {
    const load = ++loads
    state.phase = 'loading'
    return () => !disposed && load === loads
  }
  const markLoading = () => { state.phase = 'loading' }
  const markFailed = () => { loads++; clearTimers(); state.phase = 'failed' }

  /** Opens the design this page was asked for. Once one is on the canvas, only Open replaces it, after saving it. */
  async function restore(id: string): Promise<boolean> {
    if (disposed || holdsDesign) return false
    clearTimers(); state.loadError = null; state.openError = null; dismissNotice()
    const wanted = startLoad()
    return enqueue(async () => {
      try {
        const stored = wanted() ? await store.load(id) : null
        if (!wanted()) return false
        if (!stored) {
          state.phase = 'failed'
          state.loadError = `This saved design wasn’t found ${here}. Autosave is off so nothing is overwritten.`
          return false
        }
        if (!await openFigBytes(editor, stored.bytes, { source: 'autosave', wanted })) return false
        state.id = urlId = stored.meta.id; state.title = stored.meta.name; state.job = stored.meta.job
        editor.state.documentName = stored.meta.name; revision = stored.meta.revision
        notices.design = blankPageNotice(editor, stored.meta.name, true)
        savedSceneVersion = editor.state.sceneVersion; savedTitleVersion = titleVersion
        state.status = 'saved'; holdsDesign = true
        // The canvas can fail as a design is put on it. The design has its own id all the same, and takes no edits.
        if (!wanted()) return false
        state.phase = 'ready'
        return true
      } catch (error) {
        console.error('design.storage.restore_failed')
        if (!wanted()) return false
        state.phase = 'failed'
        state.loadError = error instanceof UpgradeBlocked ? error.message : 'Couldn’t open this saved design. Autosave is off so nothing is overwritten.'
        return false
      }
    })
  }

  async function openFile(file: OpenableFile): Promise<boolean> {
    const from = state.phase
    if (disposed || from === 'loading') return false
    state.openError = null
    if (holdsDesign) {
      try { endEdits(editor) } catch {
        console.error('design.open.failed')
        state.openError = 'Couldn’t finish the edit in progress, so the file wasn’t opened. Try again.'
        return false
      }
      // Loading makes the editor read-only before the previous design gets its last save.
      if (!keepDrafts('all')) return false
    }
    const { id } = state
    const clean = !isDirty()
    // Nothing can be edited from here until a design is ready again, so one last save holds all of this one.
    const wanted = startLoad()
    // The engine counts that itself as a change.
    if (clean) savedSceneVersion = editor.state.sceneVersion
    return enqueue(async () => {
      const saved = !holdsDesign || !isDirty() || await saveDesign()
      // Another tab has the old address, so a copy saved since Open was pressed is shown before anything replaces it.
      const copied = id !== null && state.id !== id
      if (copied && wanted()) state.openError = 'The file wasn’t opened, because your design was just saved as a copy. Open it again to go on.'
      const bytes = saved && !copied && wanted() ? await swapIn(file, wanted) : null
      if (!bytes && wanted()) state.phase = from
      if (!bytes || disposed) return false
      clearTimers()
      const nextTitle = titleFromOpenFile(file.name)
      state.id = null; state.title = nextTitle; state.job = null; state.loadError = null
      notices.fonts = undefined
      notices.design = blankPageNotice(editor, nextTitle)
      editor.state.documentName = nextTitle
      revision = 0
      holdsDesign = true
      if (wanted()) state.phase = 'ready'
      savedSceneVersion = -1
      state.status = 'saving'
      return writeSnapshot(bytes, snapshot())
    })
  }

  /** Puts a file in place of the open design. Without its bytes the open design stays, and the reason shows. */
  async function swapIn(file: OpenableFile, wanted: () => boolean): Promise<Uint8Array | null> {
    const refuse = (event: string, error: unknown, fallback: string) => {
      console.error(event)
      if (wanted()) {
        state.openError = error instanceof FigTooLargeError ? error.message
          : error instanceof UnreadableFileError ? CANNOT_OPEN_FILE : fallback
      }
      return null
    }
    let bytes: Uint8Array
    try { bytes = await readAsFig(editor, file) } catch (error) {
      return refuse('design.open.read_failed', error, 'Couldn’t read that file. Try choosing it again.')
    }
    if (!wanted()) return null
    try {
      const opened = await openFigBytes(editor, bytes, {
        wanted,
        deferRelease(graph, release) {
          // A Retry writes this design as it was left, so under the title it had then.
          for (const item of [...failedExports.values(), ...runningExports]) if (item.graph === graph) item.state.documentName = editor.state.documentName
          replacedGraphs.set(graph, release)
          releaseGraphs()
        },
      })
      return opened ? bytes : null
    } catch (error) {
      return refuse('design.open.failed', error, 'Couldn’t open this file. Try again.')
    }
  }

  /** Takes an item of its own each time, so one Retry that ends doesn't release what another still writes. */
  async function runExport(item: FileExport): Promise<boolean> {
    runningExports.add(item)
    try { return await exportFile(item) }
    finally { runningExports.delete(item); releaseGraphs() }
  }
  async function saveAsFile(): Promise<boolean> {
    if (disposed) return false
    const { documentName } = editor.state
    const item = { graph: editor.graph, state: { documentName } }
    const error = options.drafts?.commitAll('all')
    if (error) return offerExportRetry(item, `File wasn’t saved. ${error}`)
    // A file without the path would say it holds the design, and could replace one that does.
    try { keepOpenPath(editor) } catch (error) {
      return exportFailed(item, 'design.save_as.path_failed', error, `Couldn’t save “${documentName}” as a file, because the path in progress couldn’t be finished. Try again.`)
    }
    return runExport(item)
  }
  // Another design may be open by now. Retry still writes the one that failed.
  function retryExport(id: number) {
    const item = failedExports.get(id)
    return item && item.graph !== editor.graph ? runExport({ ...item }) : saveAsFile()
  }
  const dismissExport = (id: number) => forgetExports((_, failed) => failed === id)

  async function exportFile(item: FileExport): Promise<boolean> {
    const name = item.state.documentName
    const suggestedName = buildDownloadFileName(name, 'fig')
    // A failure after this is of something this file may lack, so finishing it leaves that alert.
    const known = failures
    let handle: { createWritable(): Promise<FileSystemWritableFileStreamLike> } | null = null
    if (!phone && typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
      try {
        // Call directly on window before serializing so the click still counts as user activation.
        handle = await window.showSaveFilePicker({
          suggestedName,
          types: [{ description: 'Figma design (.fig)', accept: { 'application/octet-stream': ['.fig'] } }],
        })
      } catch (error) {
        if ((error as { name?: string } | null)?.name === 'AbortError') return false
        return exportFailed(item, 'design.save_as.picker_failed', error, `Couldn’t open the save dialog for “${name}”. Try again.`)
      }
    }
    try {
      const snapshot = await enqueue(async () => {
        if (!disposed && item.graph === editor.graph) keepOpenText(editor)
        // As with a save: an editor that closes lets go of its pictures, so the file could lack some.
        const bytes = disposed ? null : await serializeDocument(item, true)
        if (!bytes || disposed) return null
        const fonts = figFontNotice(item.graph)
        if (handle) {
          const writable = await handle.createWritable()
          try { await writable.write(bytes); await writable.close() }
          catch (error) { await writable.abort?.().catch(() => {}); throw error }
          notifyDownloaded(suggestedName)
          return { bytes: null, fonts }
        }
        return { bytes, fonts }
      })
      if (!snapshot || disposed) return false
      // Native save sheets hide the page and trigger visibility-change flushes, so handOver runs outside the autosave queue.
      if (snapshot.bytes && await handOver(snapshot.bytes, 'application/octet-stream', suggestedName) === null) {
        return false
      }
      forgetExports(({ graph }, id) => graph === item.graph && id <= known)
      state.filesSaved++
      if (!disposed && item.graph === editor.graph) notices.fonts = snapshot.fonts
      return true
    } catch (error) {
      if (disposed) return false
      return exportFailed(item, 'design.save_as.failed', error, `Couldn’t save “${name}” as a file. Try again.`)
    }
  }

  function setTitle(next: string) {
    state.title = next
    const cleaned = cleanTitle(next)
    if (cleaned === editor.state.documentName) return
    editor.state.documentName = cleaned
    titleVersion++
    onEdit()
  }
  const commitTitle = () => { state.title = cleanTitle(state.title) }
  function saveNow() {
    if (!canSave()) return queue
    keepPath()
    // By the time a slow export finishes, the focused field may hold a different draft.
    if (!keepDrafts('all')) return queue
    clearTimers()
    return enqueueSave(true)
  }
  const flush = () => (!canSave() || !isDirty() ? queue : (clearTimers(), enqueueSave(false)))
  /** Set while the last save's picture for Recent is still being stored. Ends once it is, or couldn't be. */
  const pendingPreview = () => previewing
  const dismissNotice = () => { notices.design = null; notices.fonts = undefined }
  const settled = () => state.status === 'idle' || state.status === 'saved'

  const cleanups = [
    listen(globalThis.window, 'design:downloaded', finished),
    () => { editor.setCanvasKit = setCanvasKit },
    // An edit made before a design is ready is lost when the design arrives, or is never saved.
    watch(() => state.phase, phase => editor.setReadOnly(phase !== 'ready'), { immediate: true, flush: 'sync' }),
    // Whatever the phase: an Open is saving this design's last edits while the next one loads.
    watch(() => !settled(), (pending, _, onCleanup) => {
      if (!pending) return
      onCleanup(listen(globalThis.window, 'beforeunload', event => {
        if (!isDirty() && !hasOpenPath(editor)) return
        event.preventDefault()
        ;(event as BeforeUnloadEvent).returnValue = true
      }))
    }, { flush: 'sync' }),
    watch(() => editor.state.sceneVersion, onEdit, { flush: 'sync' }),
    watch(hasHiddenChanges, pending => {
      if (state.phase !== 'ready') return
      if (pending) return onEdit()
      // Reopening Properties before autosave puts an uncommitted number back in its field.
      if (state.status === 'unsaved' && !isDirty() && !hasOpenPath(editor)) {
        clearTimers()
        state.status = state.saveError ? 'error' : state.id ? 'saved' : 'idle'
      }
    }),
    editor.onEditorEvent('render:requested', onEdit),
    // A change to a path being edited only repaints until it is kept.
    editor.onEditorEvent('repaint:requested', () => { if (state.phase === 'ready' && settled() && hasOpenPath(editor)) state.status = 'unsaved' }),
    listen(typeof window === 'undefined' ? null : window, 'pagehide', () => { keepPath(); void flush() }),
    listen(typeof document === 'undefined' ? null : document, 'visibilitychange', () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') return
      // The last word on a phone. A path being drawn goes on when the person comes back.
      if (!editor.state.penState) keepPath()
      void flush()
    }),
  ]
  const dispose = () => { disposed = true; clearTimers(); forgetExports(() => true); for (const stop of cleanups) stop() }

  return { state, markReady, markLoading, markFailed, restore, openFile, saveAsFile, retryExport, dismissExport, saveNow, flush, pendingPreview, commitHiddenDrafts, setTitle, commitTitle, dismissNotice, dispose }
}

export type AutosaveController = ReturnType<typeof createAutosaveController>
