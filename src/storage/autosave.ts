import { reactive, watch } from 'vue'
import { buildDownloadFileName, triggerBrowserDownload } from '../download/download.ts'
import {
  endEdits, isEmptyDesign, openFigBytes, readAsFig, serializeDocument, UnreadableFileError, type Editor, type OpenableFile,
} from '../engine/index.ts'
import type { Job } from '../jobs.ts'
import { CANNOT_OPEN_FILE, titleFromOpenFile } from '../open-formats.ts'
import { createBrowserStore, type BrowserStore } from './browser-store.ts'

export const AUTOSAVE_DEBOUNCE_MS = 1500
export const AUTOSAVE_MAX_WAIT_MS = 10_000
export type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error'

export interface AutosaveState {
  phase: 'loading' | 'ready' | 'failed'
  loadError: string | null; saveError: string | null; openError: string | null
  /** The designs whose file couldn't be saved, each until Retry works or it is dismissed. */
  exportErrors: { id: number; message: string }[]
  id: string | null; title: string; job: Job['slug'] | null
  status: SaveStatus; notice: string | null
  /** Whether the browser promised to keep our storage. Null until the first save has asked. */
  persistent: boolean | null
}
export interface AutosaveOptions {
  store?: BrowserStore; initialTitle?: string; initialJob?: Job['slug'] | null; createId?: () => string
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
  const store = options.store ?? createBrowserStore()
  const createId = options.createId ?? (() => crypto.randomUUID())
  const initialTitle = cleanTitle(options.initialTitle ?? editor.state.documentName ?? 'Untitled')
  editor.state.documentName = initialTitle

  const state = reactive<AutosaveState>({
    phase: 'loading', id: null, title: initialTitle, job: options.initialJob ?? null,
    loadError: null, saveError: null, openError: null, exportErrors: [], status: 'idle', notice: null, persistent: null,
  })

  let revision = 0, titleVersion = 0, savedTitleVersion = 0
  let savedSceneVersion = editor.state.sceneVersion
  let disposed = false, forceNextSave = false
  let persistenceRequested = false
  let urlId: string | null = null
  const runningExports = new Set<FileExport>()
  const failedExports = new Map<number, FileExport>()
  let failures = 0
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
  const isDirty = () => editor.state.sceneVersion !== savedSceneVersion || titleVersion !== savedTitleVersion
  // A path being drawn joins the design, and so its saves, only when it is finished. One point alone draws nothing and is dropped.
  const drawing = () => (editor.state.penState?.vertices.length ?? 0) > 1
  const finishPath = () => { if (editor.state.penState) editor.penCommit(false) }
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
  /** One alert a design, whatever else fails or opens meanwhile. */
  function exportFailed(item: FileExport, event: string, error: unknown, message: string) {
    console.error(event, error)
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
    console.error('design.autosave.failed', error)
    state.status = 'error'
    state.saveError = 'Changes haven’t been saved in this browser.'
    return false
  }

  function onEdit() {
    if (disposed || state.phase !== 'ready' || !isDirty()) return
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

  async function writeSnapshot(bytes: Uint8Array, capturedScene: number, capturedTitle: number): Promise<boolean> {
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
        state.notice = `Saved as “${copyTitle}” because another tab updated the original.`
      } else {
        state.id = targetId; revision = result.meta.revision
      }
      showInUrl(state.id)
      savedSceneVersion = capturedScene; savedTitleVersion = capturedTitle
      state.saveError = null
      void requestPersistence()
      if (isDirty()) { state.status = 'unsaved'; void enqueueSave() } else state.status = drawing() ? 'unsaved' : 'saved'
      return true
    } catch (error) {
      return saveFailed(error)
    }
  }

  async function saveDesign(): Promise<boolean> {
    if (disposed) return false
    clearTimers()
    const capturedScene = editor.state.sceneVersion, capturedTitle = titleVersion
    state.status = 'saving'
    try {
      const bytes = await serializeDocument(editor)
      // A closing editor lets go of its pictures, so these bytes may lack some.
      return !disposed && await writeSnapshot(bytes, capturedScene, capturedTitle)
    } catch (error) {
      return saveFailed(error)
    }
  }

  function enqueueSave(force = false): Promise<void> {
    if (disposed || state.phase !== 'ready') return queue
    if (force) forceNextSave = true
    if (queuedSave) return queuedSave
    queuedSave = enqueue(async () => {
      queuedSave = null
      const forced = forceNextSave; forceNextSave = false
      if (state.phase === 'ready' && (forced || isDirty())) await saveDesign()
    })
    return queuedSave
  }

  function markReady(meta: { title?: string; job?: Job['slug'] | null } = {}) {
    if (disposed) return
    if (meta.title !== undefined && titleVersion === 0) { state.title = cleanTitle(meta.title); editor.state.documentName = state.title }
    if (meta.job !== undefined) state.job = meta.job
    savedSceneVersion = editor.state.sceneVersion; savedTitleVersion = titleVersion; state.phase = 'ready'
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

  async function restore(id: string): Promise<boolean> {
    return enqueue(async () => {
      clearTimers(); state.loadError = null; state.openError = null; state.notice = null
      const wanted = startLoad()
      try {
        const stored = await store.load(id)
        if (!wanted()) return false
        if (!stored) {
          state.phase = 'failed'
          state.loadError = 'This saved design wasn’t found in this browser. Autosave is off so nothing is overwritten.'
          return false
        }
        if (!await openFigBytes(editor, stored.bytes, { wanted })) return false
        state.id = urlId = stored.meta.id; state.title = stored.meta.name; state.job = stored.meta.job
        editor.state.documentName = stored.meta.name; revision = stored.meta.revision
        savedSceneVersion = editor.state.sceneVersion; savedTitleVersion = titleVersion
        state.phase = 'ready'; state.status = 'saved'
        return true
      } catch (error) {
        console.error('design.storage.restore_failed', id, error)
        if (!wanted()) return false
        state.phase = 'failed'
        state.loadError = 'Couldn’t open this saved design. Autosave is off so nothing is overwritten.'
        return false
      }
    })
  }

  async function openFile(file: OpenableFile): Promise<boolean> {
    const from = state.phase
    if (disposed || from === 'loading') return false
    state.openError = null
    if (from === 'ready') {
      try { endEdits(editor) } catch (error) {
        console.error('design.open.failed', error)
        state.openError = 'Couldn’t finish the edit in progress, so the file wasn’t opened. Try again.'
        return false
      }
    }
    const clean = !isDirty()
    // Nothing can be edited from here until a design is ready again, so one last save holds all of this one.
    const wanted = startLoad()
    // The engine counts that itself as a change.
    if (clean) savedSceneVersion = editor.state.sceneVersion
    return enqueue(async () => {
      const saved = from === 'failed' || !isDirty() || await saveDesign()
      const bytes = saved && wanted() ? await swapIn(file, wanted) : null
      if (!wanted()) return false
      if (!bytes) { state.phase = from; return false }
      clearTimers()
      const nextTitle = titleFromOpenFile(file.name)
      state.id = null; state.title = nextTitle; state.job = null; state.loadError = null
      state.notice = isEmptyDesign(editor) ? `“${nextTitle}” is open, but there’s nothing on its page.` : null
      editor.state.documentName = nextTitle
      revision = 0
      state.phase = 'ready'
      savedSceneVersion = -1
      state.status = 'saving'
      return writeSnapshot(bytes, editor.state.sceneVersion, titleVersion)
    })
  }

  /** Puts a file in place of the open design. Without its bytes the open design stays, and the reason shows. */
  async function swapIn(file: OpenableFile, wanted: () => boolean): Promise<Uint8Array | null> {
    const refuse = (event: string, error: unknown, reason: string) => {
      console.error(event, error)
      if (wanted()) state.openError = reason
      return null
    }
    let bytes: Uint8Array
    try { bytes = await readAsFig(editor, file) } catch (error) {
      return refuse('design.open.read_failed', error, error instanceof UnreadableFileError
        ? CANNOT_OPEN_FILE : 'Couldn’t read that file. Try choosing it again.')
    }
    if (!wanted()) return null
    try {
      const opened = await openFigBytes(editor, bytes, {
        wanted,
        deferRelease(graph, release) {
          // A Retry writes this design as it was left, so under the title it had then.
          for (const item of failedExports.values()) if (item.graph === graph) item.state.documentName = editor.state.documentName
          replacedGraphs.set(graph, release)
          releaseGraphs()
        },
      })
      return opened ? bytes : null
    } catch (error) {
      return refuse('design.open.failed', error, error instanceof UnreadableFileError ? CANNOT_OPEN_FILE : 'Couldn’t open this file. Try again.')
    }
  }

  /** Takes an item of its own each time, so one Retry that ends doesn't release what another still writes. */
  async function runExport(item: FileExport): Promise<boolean> {
    runningExports.add(item)
    try { return await exportFile(item) }
    finally { runningExports.delete(item); releaseGraphs() }
  }
  const saveAsFile = () => {
    finishPath()
    return runExport({ graph: editor.graph, state: { documentName: editor.state.documentName } })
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
    let handle: { createWritable(): Promise<FileSystemWritableFileStreamLike> } | null = null
    if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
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
    return enqueue(async () => {
      try {
        // As with a save: an editor that closes lets go of its pictures, so the file could lack some.
        const bytes = disposed ? null : await serializeDocument(item)
        if (!bytes || disposed) return false
        if (handle) {
          const writable = await handle.createWritable()
          try { await writable.write(bytes); await writable.close() }
          catch (error) { await writable.abort?.().catch(() => {}); throw error }
        } else {
          triggerBrowserDownload(bytes, 'application/octet-stream', suggestedName)
        }
        forgetExports(({ graph }) => graph === item.graph)
        return true
      } catch (error) {
        return exportFailed(item, 'design.save_as.failed', error, `Couldn’t save “${name}” as a file. Try again.`)
      }
    })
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
  const saveNow = () => (state.phase !== 'ready' ? queue : (finishPath(), clearTimers(), enqueueSave(true)))
  const flush = () => (state.phase !== 'ready' || !isDirty() ? queue : (clearTimers(), enqueueSave(false)))
  const dismissNotice = () => { state.notice = null }

  const cleanups = [
    // An edit made before a design is ready is lost when the design arrives, or is never saved.
    watch(() => state.phase, phase => editor.setReadOnly(phase !== 'ready'), { immediate: true, flush: 'sync' }),
    // Whatever the phase: an Open is saving this design's last edits while the next one loads.
    watch(() => state.status !== 'idle' && state.status !== 'saved', (pending, _, onCleanup) => {
      if (!pending) return
      onCleanup(listen(globalThis.window, 'beforeunload', event => {
        if (!isDirty() && !drawing()) return
        event.preventDefault()
        ;(event as BeforeUnloadEvent).returnValue = true
      }))
    }, { flush: 'sync' }),
    watch(() => editor.state.sceneVersion, onEdit, { flush: 'sync' }),
    editor.onEditorEvent('render:requested', onEdit),
    listen(typeof window === 'undefined' ? null : window, 'pagehide', () => { finishPath(); void flush() }),
    listen(typeof document === 'undefined' ? null : document, 'visibilitychange', () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') void flush()
    }),
  ]
  const dispose = () => { disposed = true; clearTimers(); forgetExports(() => true); for (const stop of cleanups) stop() }

  return { state, markReady, markLoading, markFailed, restore, openFile, saveAsFile, retryExport, dismissExport, saveNow, flush, setTitle, commitTitle, dismissNotice, dispose }
}

export type AutosaveController = ReturnType<typeof createAutosaveController>
