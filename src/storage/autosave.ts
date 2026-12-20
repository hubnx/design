import { reactive, watch } from 'vue'
import { buildDownloadFileName, triggerBrowserDownload } from '../download/download.ts'
import { openFigBytes, serializeDocument, type Editor } from '../engine/index.ts'
import type { Job } from '../jobs.ts'
import { createBrowserStore, type BrowserStore } from './browser-store.ts'

export const AUTOSAVE_DEBOUNCE_MS = 1500
export const AUTOSAVE_MAX_WAIT_MS = 10_000
export type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error'
export type StorageErrorKind = 'save' | 'load' | 'open' | 'export'

export interface AutosaveState {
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
    id: null, title: initialTitle, job: options.initialJob ?? null, status: 'idle', notice: null, error: null, errorKind: null,
  })

  let phase: 'loading' | 'ready' | 'failed' = 'loading'
  let revision = 0, titleVersion = 0, savedTitleVersion = 0
  let savedSceneVersion = editor.state.sceneVersion
  let suppressEdits = false, disposed = false, forceNextSave = false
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
  async function swapGraph(bytes: Uint8Array) {
    suppressEdits = true
    try { await openFigBytes(editor, bytes) } finally { suppressEdits = false }
  }

  function onEdit() {
    if (disposed || suppressEdits || phase !== 'ready' || !isDirty()) return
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
        state.id = copyId; state.title = copyTitle; editor.state.documentName = copyTitle; revision = copy.meta.revision
        updateDocumentUrl(copyId)
        state.notice = `Saved as “${copyTitle}” because another tab updated the original.`
      } else {
        const needsUrl = state.id !== targetId
        state.id = targetId; revision = result.meta.revision
        if (needsUrl) updateDocumentUrl(targetId)
      }
      savedSceneVersion = capturedScene; savedTitleVersion = capturedTitle
      clearError('save')
      if (isDirty()) { state.status = 'unsaved'; void enqueueSave() } else state.status = 'saved'
      return true
    } catch (error) {
      console.error('design.autosave.failed', error)
      state.status = 'error'
      setError('save', 'Changes haven’t been saved in this browser.')
      return false
    }
  }

  async function performSave(forced: boolean): Promise<boolean> {
    if (disposed || phase !== 'ready') return false
    if (!forced && !isDirty()) return true
    clearTimers()
    const capturedScene = editor.state.sceneVersion, capturedTitle = titleVersion
    state.status = 'saving'
    try {
      return await writeSnapshot(await serializeDocument(editor), capturedScene, capturedTitle)
    } catch (error) {
      console.error('design.autosave.failed', error)
      state.status = 'error'
      setError('save', 'Changes haven’t been saved in this browser.')
      return false
    }
  }

  function enqueueSave(force = false): Promise<void> {
    if (disposed || phase !== 'ready') return queue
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
    savedSceneVersion = editor.state.sceneVersion; savedTitleVersion = titleVersion; phase = 'ready'
  }

  function markFailed(message?: string) {
    clearTimers(); phase = 'failed'
    if (message) setError('load', message)
  }

  async function restore(id: string): Promise<boolean> {
    return enqueue(async () => {
      clearTimers(); phase = 'loading'; clearError(); state.notice = null
      try {
        const stored = await store.load(id)
        if (!stored) {
          phase = 'failed'
          setError('load', 'This saved design wasn’t found in this browser. Autosave is off so nothing is overwritten.')
          return false
        }
        await swapGraph(stored.bytes)
        state.id = stored.meta.id; state.title = stored.meta.name; state.job = stored.meta.job
        editor.state.documentName = stored.meta.name; revision = stored.meta.revision
        savedSceneVersion = editor.state.sceneVersion; savedTitleVersion = titleVersion
        phase = 'ready'; state.status = 'saved'
        return true
      } catch (error) {
        phase = 'failed'
        console.error('design.storage.restore_failed', id, error)
        setError('load', 'Couldn’t open this saved design. Autosave is off so nothing is overwritten.')
        return false
      }
    })
  }

  async function openFile(file: { name: string; arrayBuffer(): Promise<ArrayBuffer> }): Promise<boolean> {
    return enqueue(async () => {
      clearError('open')
      if (phase === 'ready' && isDirty() && !(await performSave(false))) return false
      let bytes: Uint8Array
      try { bytes = new Uint8Array(await file.arrayBuffer()) } catch (error) {
        console.error('design.open.read_failed', error)
        setError('open', 'Couldn’t read that file. Try choosing it again.')
        return false
      }
      try { await swapGraph(bytes) } catch (error) {
        console.error('design.open.parse_failed', error)
        setError('open', 'Design can’t open this file. Try a valid .fig file.')
        return false
      }
      clearTimers()
      const nextTitle = titleFromFileName(file.name)
      state.id = null; state.title = nextTitle; state.job = null; state.notice = null; clearError()
      editor.state.documentName = nextTitle; revision = 0; phase = 'ready'; savedSceneVersion = -1
      await writeSnapshot(bytes, editor.state.sceneVersion, titleVersion)
      return true
    })
  }

  async function saveAsFile(): Promise<boolean> {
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
        const bytes = await serializeDocument(editor)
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
  const saveNow = () => (phase !== 'ready' ? queue : (clearTimers(), enqueueSave(true)))
  const flush = () => (phase !== 'ready' || !isDirty() ? queue : (clearTimers(), enqueueSave(false)))
  const dismissNotice = () => { state.notice = null }

  const cleanups = [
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
