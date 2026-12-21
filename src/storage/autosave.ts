import { reactive, watch } from 'vue'
import { buildDownloadFileName, triggerBrowserDownload } from '../download/download.ts'
import { openFigBytes, serializeDocument, type Editor } from '../engine/index.ts'
import type { Job } from '../jobs.ts'
import { createBrowserStore, type BrowserStore } from './browser-store.ts'

export const AUTOSAVE_DEBOUNCE_MS = 1500
export const AUTOSAVE_MAX_WAIT_MS = 10_000
export type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error'
export type StorageErrorKind = 'load' | 'open' | 'export'

export interface AutosaveState {
  phase: 'loading' | 'ready' | 'failed'
  saveError: string | null
  id: string | null; title: string; job: Job['slug'] | null
  status: SaveStatus; notice: string | null; error: string | null; errorKind: StorageErrorKind | null
}
export interface AutosaveOptions {
  store?: BrowserStore; initialTitle?: string; initialJob?: Job['slug'] | null; createId?: () => string
}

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
    saveError: null, status: 'idle', notice: null, error: null, errorKind: null,
  })

  let revision = 0, titleVersion = 0, savedTitleVersion = 0
  let savedSceneVersion = editor.state.sceneVersion
  let disposed = false, forceNextSave = false
  let persistenceRequested = false
  const pendingExports = new Set<Promise<boolean>>()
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
  const setError = (kind: StorageErrorKind, message: string) => { state.errorKind = kind; state.error = message }
  const clearError = (kind?: StorageErrorKind) => { if (!kind || state.errorKind === kind) { state.error = null; state.errorKind = null } }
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
        updateDocumentUrl(copyId)
        state.notice = `Saved as “${copyTitle}” because another tab updated the original.`
      } else {
        const needsUrl = state.id !== targetId
        state.id = targetId; revision = result.meta.revision
        if (needsUrl) updateDocumentUrl(targetId)
      }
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

  function markFailed(message?: string) {
    clearTimers(); state.phase = 'failed'
    if (message) setError('load', message)
  }

  async function restore(id: string): Promise<boolean> {
    return enqueue(async () => {
      clearTimers(); state.phase = 'loading'; clearError(); state.notice = null
      try {
        const stored = await store.load(id)
        if (!stored) {
          state.phase = 'failed'
          setError('load', 'This saved design wasn’t found in this browser. Autosave is off so nothing is overwritten.')
          return false
        }
        await openFigBytes(editor, stored.bytes)
        state.id = stored.meta.id; state.title = stored.meta.name; state.job = stored.meta.job
        editor.state.documentName = stored.meta.name; revision = stored.meta.revision
        savedSceneVersion = editor.state.sceneVersion; savedTitleVersion = titleVersion
        state.phase = 'ready'; state.status = 'saved'
        return true
      } catch (error) {
        state.phase = 'failed'
        console.error('design.storage.restore_failed', id, error)
        setError('load', 'Couldn’t open this saved design. Autosave is off so nothing is overwritten.')
        return false
      }
    })
  }

  async function openFile(file: { name: string; arrayBuffer(): Promise<ArrayBuffer> }): Promise<boolean> {
    if (state.phase !== 'ready') return false
    return enqueue(async () => {
      clearError('open')
      if (isDirty() && !(await performSave(false))) return false
      let bytes: Uint8Array
      try { bytes = new Uint8Array(await file.arrayBuffer()) } catch (error) {
        console.error('design.open.read_failed', error)
        setError('open', 'Couldn’t read that file. Try choosing it again.')
        return false
      }
      try {
        const opened = await openFigBytes(editor, bytes, {
          savePending: () => isDirty() ? performSave(false) : undefined,
          // A file picker may still need the previous graph's unopened pages.
          deferRelease(release) {
            if (!pendingExports.size) return release()
            void Promise.allSettled(pendingExports).then(release)
            pendingExports.clear()
          },
        })
        if (!opened) return false
      } catch (error) {
        console.error('design.open.parse_failed', error)
        setError('open', 'Design can’t open this file. Try a valid .fig file.')
        return false
      }
      clearTimers()
      const nextTitle = titleFromFileName(file.name)
      state.id = null; state.title = nextTitle; state.job = null; state.notice = null; clearError()
      editor.state.documentName = nextTitle
      revision = 0
      savedSceneVersion = -1
      state.status = 'saving'
      return writeSnapshot(bytes, editor.state.sceneVersion, titleVersion)
    })
  }

  function saveAsFile() {
    const exporting = exportFile()
    pendingExports.add(exporting)
    return exporting.finally(() => pendingExports.delete(exporting))
  }

  async function exportFile(): Promise<boolean> {
    const source = { graph: editor.graph, state: { documentName: editor.state.documentName } }
    const suggestedName = buildDownloadFileName(cleanTitle(state.title), 'fig')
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
        setError('export', 'Couldn’t open the save dialog. Try again.')
        return false
      }
    }
    return enqueue(async () => {
      try {
        const bytes = await serializeDocument(source)
        if (handle) {
          const writable = await handle.createWritable()
          try { await writable.write(bytes); await writable.close() }
          catch (error) { await writable.abort?.().catch(() => {}); throw error }
        } else {
          triggerBrowserDownload(bytes, 'application/octet-stream', suggestedName)
        }
        clearError('export')
        return true
      } catch (error) {
        console.error('design.save_as.failed', error)
        setError('export', 'Couldn’t save the file. Try again.')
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
  const dispose = () => { disposed = true; clearTimers(); for (const stop of cleanups) stop() }

  return { state, markReady, markFailed, restore, openFile, saveAsFile, saveNow, flush, setTitle, commitTitle, dismissNotice, dispose }
}

export type AutosaveController = ReturnType<typeof createAutosaveController>
