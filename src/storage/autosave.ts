import { reactive, watch } from 'vue'
import { buildDownloadFileName, triggerBrowserDownload } from '../download/download.ts'
import { openFigBytes, serializeDocument, UnreadableFileError, type Editor } from '../engine/index.ts'
import type { Job } from '../jobs.ts'
import { createBrowserStore, type BrowserStore } from './browser-store.ts'

export const AUTOSAVE_DEBOUNCE_MS = 1500
export const AUTOSAVE_MAX_WAIT_MS = 10_000
export type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error'
export type StorageErrorKind = 'open' | 'export'

export interface AutosaveState {
  phase: 'loading' | 'ready' | 'failed'
  loadError: string | null; saveError: string | null
  id: string | null; title: string; job: Job['slug'] | null
  status: SaveStatus; notice: string | null; error: string | null; errorKind: StorageErrorKind | null
}
interface OpenedFile { name: string; arrayBuffer(): Promise<ArrayBuffer> }
export interface AutosaveOptions {
  store?: BrowserStore; initialTitle?: string; initialJob?: Job['slug'] | null; createId?: () => string
}

// The design an export was asked for. Its graph is live while that design is open.
interface FileExport { graph: Editor['graph']; state: { documentName: string } }

const cleanTitle = (name: string) => name.trim() || 'Untitled'
const titleFromFileName = (name: string) => cleanTitle(name.replace(/\.fig$/i, ''))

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
    loadError: null, saveError: null, status: 'idle', notice: null, error: null, errorKind: null,
  })

  let revision = 0, titleVersion = 0, savedTitleVersion = 0
  let savedSceneVersion = editor.state.sceneVersion
  let disposed = false, forceNextSave = false
  let persistenceRequested = false
  let urlId: string | null = null
  const runningExports = new Set<FileExport>()
  let failedExport: FileExport | null = null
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
  // An export's unopened pages live in its graph, so a replaced graph stays until no export, running or failed, needs it.
  function releaseGraphs() {
    for (const [graph, release] of replacedGraphs) {
      if ([failedExport, ...runningExports].some(item => item?.graph === graph)) continue
      replacedGraphs.delete(graph)
      release()
    }
  }
  function showError(kind: StorageErrorKind | null, message: string | null, failed: FileExport | null = null) {
    state.errorKind = kind; state.error = message; failedExport = failed
    releaseGraphs()
  }
  const clearError = (kind?: StorageErrorKind) => { if (!kind || state.errorKind === kind) showError(null, null) }
  function clearTimers() {
    if (debounceTimer !== null) { clearTimeout(debounceTimer); debounceTimer = null }
    if (maxWaitTimer !== null) { clearTimeout(maxWaitTimer); maxWaitTimer = null }
  }

  async function requestPersistence() {
    if (persistenceRequested) return
    persistenceRequested = true
    try {
      const storage = globalThis.navigator?.storage
      if (storage?.persist) console.info('design.storage.persist', await storage.persist())
    } catch (error) {
      console.error('design.storage.persist_failed', error)
    }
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
      if (isDirty()) { state.status = 'unsaved'; void enqueueSave() } else state.status = 'saved'
      return true
    } catch (error) {
      return saveFailed(error)
    }
  }

  async function performSave(forced: boolean): Promise<boolean> {
    if (disposed || state.phase !== 'ready') return false
    if (!forced && !isDirty()) return true
    clearTimers()
    const capturedScene = editor.state.sceneVersion, capturedTitle = titleVersion
    state.status = 'saving'
    try {
      return await writeSnapshot(await serializeDocument(editor), capturedScene, capturedTitle)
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
      await performSave(forced)
    })
    return queuedSave
  }

  function markReady(meta: { title?: string; job?: Job['slug'] | null } = {}) {
    if (disposed) return
    if (meta.title !== undefined && titleVersion === 0) { state.title = cleanTitle(meta.title); editor.state.documentName = state.title }
    if (meta.job !== undefined) state.job = meta.job
    savedSceneVersion = editor.state.sceneVersion; savedTitleVersion = titleVersion; state.phase = 'ready'
  }

  const markLoading = () => { state.phase = 'loading' }
  const markFailed = () => { clearTimers(); state.phase = 'failed' }

  async function restore(id: string): Promise<boolean> {
    return enqueue(async () => {
      clearTimers(); state.phase = 'loading'; state.loadError = null; clearError(); state.notice = null
      try {
        const stored = await store.load(id)
        if (!stored) {
          state.phase = 'failed'
          state.loadError = 'This saved design wasn’t found in this browser. Autosave is off so nothing is overwritten.'
          return false
        }
        await openFigBytes(editor, stored.bytes)
        state.id = urlId = stored.meta.id; state.title = stored.meta.name; state.job = stored.meta.job
        editor.state.documentName = stored.meta.name; revision = stored.meta.revision
        savedSceneVersion = editor.state.sceneVersion; savedTitleVersion = titleVersion
        state.phase = 'ready'; state.status = 'saved'
        return true
      } catch (error) {
        state.phase = 'failed'
        console.error('design.storage.restore_failed', id, error)
        state.loadError = 'Couldn’t open this saved design. Autosave is off so nothing is overwritten.'
        return false
      }
    })
  }

  async function openFile(file: OpenedFile): Promise<boolean> {
    const from = state.phase
    if (disposed || from === 'loading') return false
    // After a failed start, Retry and a second Open wait for this file.
    if (from === 'failed') state.phase = 'loading'
    const during = state.phase
    // dispose() or markFailed() can come in any wait. Nothing is swapped or written after them.
    const wanted = () => !disposed && state.phase === during
    return enqueue(async () => {
      const bytes = await swapIn(file, wanted, () => from === 'ready' && isDirty())
      if (!wanted()) return false
      if (!bytes) { state.phase = from; return false }
      clearTimers()
      const nextTitle = titleFromFileName(file.name)
      state.id = null; state.title = nextTitle; state.job = null; state.notice = null; state.loadError = null; clearError()
      editor.state.documentName = nextTitle
      revision = 0
      state.phase = 'ready'
      savedSceneVersion = -1
      state.status = 'saving'
      return writeSnapshot(bytes, editor.state.sceneVersion, titleVersion)
    })
  }

  /** Puts a file in place of the open design. Without its bytes the open design stays, and the reason shows. */
  async function swapIn(file: OpenedFile, wanted: () => boolean, unsaved: () => boolean): Promise<Uint8Array | null> {
    const savePending = () => !wanted() ? Promise.resolve(false) : unsaved() ? performSave(false) : undefined
    clearError('open')
    const saving = savePending()
    if (saving && !(await saving)) return null
    let bytes: Uint8Array
    try { bytes = new Uint8Array(await file.arrayBuffer()) } catch (error) {
      console.error('design.open.read_failed', error)
      showError('open', 'Couldn’t read that file. Try choosing it again.')
      return null
    }
    if (!wanted()) return null
    try {
      const opened = await openFigBytes(editor, bytes, {
        savePending,
        deferRelease(graph, release) { replacedGraphs.set(graph, release); releaseGraphs() },
      })
      return opened ? bytes : null
    } catch (error) {
      console.error('design.open.failed', error)
      showError('open', error instanceof UnreadableFileError
        ? 'Design can’t open this file. Try a valid .fig file.'
        : 'Couldn’t finish the edit in progress, so the file wasn’t opened. Try again.')
      return null
    }
  }

  async function runExport(item: FileExport): Promise<boolean> {
    runningExports.add(item)
    try { return await exportFile(item) }
    finally { runningExports.delete(item); releaseGraphs() }
  }
  const saveAsFile = () => runExport({ graph: editor.graph, state: { documentName: editor.state.documentName } })
  // Another design may be open by now. Retry still writes the one that failed.
  const retryExport = () => failedExport && failedExport.graph !== editor.graph ? runExport(failedExport) : saveAsFile()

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
        console.error('design.save_as.picker_failed', error)
        showError('export', `Couldn’t open the save dialog for “${name}”. Try again.`, item)
        return false
      }
    }
    return enqueue(async () => {
      try {
        const bytes = await serializeDocument(item)
        if (handle) {
          const writable = await handle.createWritable()
          try { await writable.write(bytes); await writable.close() }
          catch (error) { await writable.abort?.().catch(() => {}); throw error }
        } else {
          triggerBrowserDownload(bytes, 'application/octet-stream', suggestedName)
        }
        if (failedExport?.graph === item.graph) clearError('export')
        return true
      } catch (error) {
        console.error('design.save_as.failed', error)
        showError('export', `Couldn’t save “${name}” as a file. Try again.`, item)
        return false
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
  const saveNow = () => (state.phase !== 'ready' ? queue : (clearTimers(), enqueueSave(true)))
  const flush = () => (state.phase !== 'ready' || !isDirty() ? queue : (clearTimers(), enqueueSave(false)))
  const dismissNotice = () => { state.notice = null }

  const cleanups = [
    // An edit made before a design is ready is lost when the design arrives, or is never saved.
    watch(() => state.phase, phase => editor.setReadOnly(phase !== 'ready'), { immediate: true, flush: 'sync' }),
    watch(() => state.phase === 'ready' && state.status !== 'idle' && state.status !== 'saved', (pending, _, onCleanup) => {
      if (!pending) return
      onCleanup(listen(globalThis.window, 'beforeunload', event => {
        if (!isDirty()) return
        event.preventDefault()
        ;(event as BeforeUnloadEvent).returnValue = true
      }))
    }, { flush: 'sync' }),
    watch(() => editor.state.sceneVersion, onEdit, { flush: 'sync' }),
    editor.onEditorEvent('render:requested', onEdit),
    listen(typeof window === 'undefined' ? null : window, 'pagehide', () => { void flush() }),
    listen(typeof document === 'undefined' ? null : document, 'visibilitychange', () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') void flush()
    }),
  ]
  const dispose = () => { disposed = true; clearTimers(); clearError(); for (const stop of cleanups) stop() }

  return { state, markReady, markLoading, markFailed, restore, openFile, saveAsFile, retryExport, saveNow, flush, setTitle, commitTitle, dismissNotice, dispose }
}

export type AutosaveController = ReturnType<typeof createAutosaveController>
