// Rules: every data-loss case from the rejected first try is guarded here —
// Open keeps the previous design under its id; a failed load never saves; page hide flushes edits before debounce;
// two tabs make a copy, not an overwrite; a corrupt Open leaves saving running; Save as file and autosave never overlap;
// the save picker opens before serializing; and reloading ?doc=<id> restores the design with its title and job.
import { readFileSync } from 'node:fs'
import { reactive } from 'vue'
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest'
import { createDesignEditor, serializeDocument } from '../engine/index.ts'
import * as engine from '../engine/index.ts'
import { AUTOSAVE_DEBOUNCE_MS, AUTOSAVE_MAX_WAIT_MS, createAutosaveController } from './autosave.ts'
import { createBrowserStore, type BrowserStore } from './browser-store.ts'
import { createStubIndexedDB } from './stub-idb.ts'

function makeEditor() {
  const { editor } = createDesignEditor()
  return editor
}

function makeFakeEditor(name = 'Untitled') {
  const listeners = new Map<string, Set<() => void>>()
  const state = reactive({ sceneVersion: 0, documentName: name })
  const editor = {
    state,
    graph: { label: 'initial' },
    onEditorEvent(event: string, listener: () => void) {
      const set = listeners.get(event) ?? new Set()
      set.add(listener)
      listeners.set(event, set)
      return () => set.delete(listener)
    },
    replaceGraph(next: unknown) { editor.graph = next as typeof editor.graph; state.sceneVersion++ },
    releaseGraphResources: vi.fn(),
    isInteractiveEditing: () => false,
    setReadOnly: vi.fn(),
    flushNudge: vi.fn(),
    zoomToFit: vi.fn(),
    undo: { peekRedo: () => undefined },
  }
  return editor as unknown as ReturnType<typeof makeEditor>
}

function stubBrowserWindow(search = '') {
  const winListeners = new Map<string, Set<EventListener>>()
  const docListeners = new Map<string, Set<EventListener>>()
  let currentUrl = `/editor/${search}`
  const replaceState = vi.fn((_: unknown, __: string, url: string) => { currentUrl = url })
  const win = {
    location: { pathname: '/editor/', search },
    history: { replaceState },
    addEventListener(type: string, fn: EventListener) { (winListeners.get(type) ?? winListeners.set(type, new Set()).get(type)!).add(fn) },
    removeEventListener(type: string, fn: EventListener) { winListeners.get(type)?.delete(fn) },
    dispatch(type: string) {
      const event = new Event(type, { cancelable: true })
      for (const fn of winListeners.get(type) ?? []) fn(event)
      return event
    },
    dispatchEvent: vi.fn(),
  }
  const doc = {
    visibilityState: 'visible',
    addEventListener(type: string, fn: EventListener) { (docListeners.get(type) ?? docListeners.set(type, new Set()).get(type)!).add(fn) },
    removeEventListener(type: string, fn: EventListener) { docListeners.get(type)?.delete(fn) },
    hide() {
      doc.visibilityState = 'hidden'
      for (const fn of docListeners.get('visibilitychange') ?? []) fn(new Event('visibilitychange'))
    },
  }
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', doc)
  return { win, doc, replaceState, url: () => currentUrl }
}

function deferred<T = void>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

async function flushMicrotasks() {
  for (let i = 0; i < 24; i++) await Promise.resolve()
}

function fileFromBytes(name: string, bytes: Uint8Array) {
  return { name, size: bytes.byteLength, arrayBuffer: async () => new Uint8Array(bytes).buffer }
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('loss-proof saving, Open and Save as file', () => {
  test('Open keeps the previous design (including unsaved edits) under its own id and opens the file under a new id', async () => {
    const { replaceState } = stubBrowserWindow()
    const { idb } = createStubIndexedDB()
    const store = createBrowserStore(idb)

    // Create a valid .fig file to open.
    const openedSource = makeEditor()
    openedSource.graph.createNode('TEXT', openedSource.state.currentPageId, { name: 'OpenedText', text: 'From Disk', width: 200, height: 40 })
    const diskBytes = await serializeDocument(openedSource)

    // Current design A has an existing saved version plus a new unsaved edit.
    const editor = makeEditor()
    const frame = editor.graph.createNode('FRAME', editor.state.currentPageId, { name: 'DesignA', width: 500, height: 500 })
    const ids = ['doc-a', 'doc-b']
    const controller = createAutosaveController(editor, { store, initialTitle: 'Design A', initialJob: 'flyer', createId: () => ids.shift()! })
    controller.markReady({ title: 'Design A', job: 'flyer' })

    // First edit saved under doc-a.
    editor.graph.createNode('TEXT', frame.id, { name: 'Original', text: 'V1', width: 100, height: 30 })
    editor.state.sceneVersion++
    await controller.saveNow()
    expect(controller.state.id).toBe('doc-a')

    // Unsaved edit made just before clicking Open.
    editor.graph.createNode('TEXT', frame.id, { name: 'BeforeOpen', text: 'Keep This Edit', width: 150, height: 30 })
    editor.state.sceneVersion++
    expect(controller.state.status).toBe('unsaved')

    const ok = await controller.openFile(fileFromBytes('Poster From Disk.fig', diskBytes))
    expect(ok).toBe(true)
    expect(controller.state.id).toBe('doc-b')
    expect(controller.state.title).toBe('Poster From Disk')
    expect(controller.state.job).toBeNull()
    expect(replaceState).toHaveBeenLastCalledWith(null, '', '/editor/?doc=doc-b')

    // Verify Design A kept its unsaved pre-Open edit intact under doc-a!
    const keptA = await store.load('doc-a')
    expect(keptA?.meta).toMatchObject({ id: 'doc-a', name: 'Design A', job: 'flyer', revision: 2 })
    const verifyEditor = makeEditor()
    await engine.openFigBytes(verifyEditor, keptA!.bytes)
    expect([...verifyEditor.graph.nodes.values()].some((node) => node.text === 'Keep This Edit')).toBe(true)

    // Verify doc-b holds the opened file.
    const storedB = await store.load('doc-b')
    expect(storedB?.meta).toMatchObject({ id: 'doc-b', name: 'Poster From Disk', job: null, revision: 1 })
    expect([...editor.graph.nodes.values()].some((node) => node.text === 'From Disk')).toBe(true)

    controller.dispose()
  })

  test('a failed load never starts autosave and never overwrites stored data', async () => {
    vi.useFakeTimers()
    const { win, doc } = stubBrowserWindow('?doc=corrupt')
    const { idb } = createStubIndexedDB()
    const store = createBrowserStore(idb)
    // Seed corrupt bytes under id "corrupt" to prove a failed load cannot overwrite them with an empty canvas.
    await store.save({ id: 'corrupt', name: 'Precious', job: 'poster', bytes: new Uint8Array([9, 9, 9]), expectedRevision: 0 })
    const saveSpy = vi.spyOn(store, 'save')
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const editor = makeEditor()
    const controller = createAutosaveController(editor, { store })

    // Case 1: corrupt stored design
    expect(await controller.restore('corrupt')).toBe(false)
    expect(controller.state.loadError).toMatch(/autosave is off/i)

    // Try every trigger that could possibly start a save: edits, timers, pagehide, visibilitychange, saveNow.
    editor.state.sceneVersion++
    controller.setTitle('Overwritten')
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MAX_WAIT_MS * 2)
    win.dispatch('pagehide')
    doc.hide()
    await controller.saveNow()
    await flushMicrotasks()

    expect(saveSpy).not.toHaveBeenCalled()
    expect([...(await store.load('corrupt'))!.bytes]).toEqual([9, 9, 9])

    // Case 2: missing stored design
    expect(await controller.restore('missing')).toBe(false)
    expect(controller.state.loadError).toMatch(/wasn’t found/i)
    editor.state.sceneVersion++
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MAX_WAIT_MS)
    await controller.saveNow()
    expect(saveSpy).not.toHaveBeenCalled()

    controller.dispose()
  })

  test('pagehide alone saves a fresh edit before the debounce expires', async () => {
    vi.useFakeTimers()
    const { win } = stubBrowserWindow()
    const store = createBrowserStore(createStubIndexedDB().idb)
    vi.spyOn(engine, 'serializeDocument').mockResolvedValue(new Uint8Array([7]))
    const editor = makeFakeEditor()
    const controller = createAutosaveController(editor, { store, createId: () => 'draft' })
    controller.markReady()
    editor.state.sceneVersion++
    win.dispatch('pagehide')
    await flushMicrotasks()
    expect((await store.load('draft'))?.bytes).toEqual(new Uint8Array([7]))
    controller.dispose()
  })

  test('an edit during a save triggers a follow-up and visibilitychange (hidden) flushes immediately', async () => {
    vi.useFakeTimers()
    const { doc } = stubBrowserWindow()
    const { idb } = createStubIndexedDB()
    const store = createBrowserStore(idb)

    const editor = makeFakeEditor('Draft')
    const firstWrite = deferred<Uint8Array>()
    let serializeCount = 0
    vi.spyOn(engine, 'serializeDocument').mockImplementation(async () => {
      serializeCount++
      const version = editor.state.sceneVersion
      if (serializeCount === 1) return firstWrite.promise
      return new Uint8Array([version])
    })

    const controller = createAutosaveController(editor, { store, createId: () => 'doc-1' })
    controller.markReady({ title: 'Draft', job: 'flyer' })

    // Edit 1 starts Save #1 after 1.5 s.
    editor.state.sceneVersion = 1
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS)
    expect(serializeCount).toBe(1)
    expect(controller.state.status).toBe('saving')

    // Edit 2 arrives mid-save.
    editor.state.sceneVersion = 2

    // Release Save #1 — Save #2 must follow immediately without waiting another 1.5 s.
    firstWrite.resolve(new Uint8Array([1]))
    await flushMicrotasks()

    expect(serializeCount).toBe(2)
    const stored = await store.load('doc-1')
    expect(stored?.meta.revision).toBe(2)
    expect([...stored!.bytes]).toEqual([2])
    expect(controller.state.status).toBe('saved')

    // Also check visibilitychange -> hidden flushes an edit immediately without waiting 1.5 s.
    editor.state.sceneVersion = 3
    doc.hide()
    await flushMicrotasks()
    expect(serializeCount).toBe(3)
    expect([...(await store.load('doc-1'))!.bytes]).toEqual([3])

    controller.dispose()
  })

  test('two tabs make a copy named "<title> (copy)" and update the URL instead of overwriting', async () => {
    const { replaceState } = stubBrowserWindow('?doc=doc-1')
    const { idb } = createStubIndexedDB()
    const store = createBrowserStore(idb)

    const seed = makeEditor()
    seed.graph.createNode('TEXT', seed.state.currentPageId, { text: 'Initial', width: 100, height: 30 })
    await store.save({ id: 'doc-1', name: 'Summer Flyer', job: 'flyer', bytes: await serializeDocument(seed), expectedRevision: 0 })

    // Both tabs load revision 1.
    const editorA = makeEditor()
    const tabA = createAutosaveController(editorA, { store, createId: () => 'copy-a' })
    expect(await tabA.restore('doc-1')).toBe(true)

    const editorB = makeEditor()
    const tabB = createAutosaveController(editorB, { store, createId: () => 'copy-b' })
    expect(await tabB.restore('doc-1')).toBe(true)

    // Tab A edits and saves revision 2.
    editorA.graph.createNode('TEXT', editorA.state.currentPageId, { text: 'Tab A Edit', width: 120, height: 30 })
    editorA.state.sceneVersion++
    await tabA.saveNow()
    expect((await store.load('doc-1'))?.meta.revision).toBe(2)

    // Tab B edits and saves against stale revision 1 -> must NOT overwrite doc-1!
    editorB.graph.createNode('TEXT', editorB.state.currentPageId, { text: 'Tab B Edit', width: 120, height: 30 })
    editorB.state.sceneVersion++
    await tabB.saveNow()

    expect(tabB.state.id).toBe('copy-b')
    expect(tabB.state.title).toBe('Summer Flyer (copy)')
    expect(editorB.state.documentName).toBe('Summer Flyer (copy)')
    expect(tabB.state.job).toBe('flyer')
    expect(tabB.state.notice).toContain('Summer Flyer (copy)')
    expect(tabB.state.status).toBe('saved')
    expect(replaceState).toHaveBeenLastCalledWith(null, '', '/editor/?doc=copy-b')

    // Original doc-1 still has Tab A's version at revision 2.
    const original = await store.load('doc-1')
    expect(original?.meta).toMatchObject({ id: 'doc-1', name: 'Summer Flyer', revision: 2 })
    const checkA = makeEditor()
    await engine.openFigBytes(checkA, original!.bytes)
    expect([...checkA.graph.nodes.values()].some((node) => node.text === 'Tab A Edit')).toBe(true)
    expect([...checkA.graph.nodes.values()].some((node) => node.text === 'Tab B Edit')).toBe(false)

    // Copy has Tab B's version at revision 1 with the job preserved.
    const copy = await store.load('copy-b')
    expect(copy?.meta).toMatchObject({ id: 'copy-b', name: 'Summer Flyer (copy)', job: 'flyer', revision: 1 })
    const checkB = makeEditor()
    await engine.openFigBytes(checkB, copy!.bytes)
    expect([...checkB.graph.nodes.values()].some((node) => node.text === 'Tab B Edit')).toBe(true)

    // The copy notice must survive Save as file, alongside the fonts this file needs.
    const { computerFontFamilies } = await import('../engine/user-fonts.ts')
    computerFontFamilies.value = ['Flyer Sans']
    onTestFinished(() => { computerFontFamilies.value = [] })
    editorB.graph.createNode('TEXT', editorB.state.currentPageId, { text: 'Headline', fontFamily: 'Flyer Sans' })
    window.showSaveFilePicker = async () => ({ createWritable: async () => ({ write: vi.fn(), close: vi.fn() }) })
    expect(await tabB.saveAsFile()).toBe(true)
    expect(tabB.state.notice).toContain('Summer Flyer (copy)')
    expect(tabB.state.notice).toContain('Flyer Sans')
    tabB.dismissNotice()
    expect(tabB.state.notice).toBeNull()

    tabA.dispose()
    tabB.dispose()
  })

  test('Open warns before reading a file over 100 MB even if the read would fail', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const editor = makeEditor()
    const original = editor.graph
    const store = createBrowserStore(createStubIndexedDB().idb)
    const controller = createAutosaveController(editor, { store, initialTitle: 'Original' })
    controller.markReady()
    const file = new File([new ArrayBuffer(engine.MAX_IMPORT_BYTES + 1)], 'large.fig')
    const read = vi.spyOn(file, 'arrayBuffer').mockRejectedValue(new Error('NotReadableError'))

    expect(await controller.openFile(file)).toBe(false)
    expect(read).not.toHaveBeenCalled()
    expect(controller.state.openError).toBe('This file is too large to open in the browser (over 100 MB). Split it into smaller files and try again.')
    expect(controller.state).toMatchObject({ phase: 'ready', title: 'Original', id: null })
    expect(editor.graph).toBe(original)

    expect(await controller.openFile(fileFromBytes('broken.fig', new Uint8Array([1, 2, 3])))).toBe(false)
    expect(controller.state.openError).toBe('Design can’t open this file. Try a valid .fig, SVG, PNG, JPG or WebP file.')
    controller.dispose()
  })

  test('a corrupt Open leaves the current design and its autosaving running untouched', async () => {
    vi.useFakeTimers()
    const { replaceState } = stubBrowserWindow()
    const { idb } = createStubIndexedDB()
    const store = createBrowserStore(idb)
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const editor = makeEditor()
    const frame = editor.graph.createNode('FRAME', editor.state.currentPageId, { name: 'StayAlive', width: 300, height: 300 })
    const controller = createAutosaveController(editor, { store, initialTitle: 'Live Design', createId: () => 'doc-live' })
    controller.markReady({ title: 'Live Design', job: 'logo' })

    editor.state.sceneVersion++
    await controller.saveNow()
    expect(controller.state.id).toBe('doc-live')
    const graphBefore = editor.graph

    // Try opening corrupt bytes.
    const ok = await controller.openFile(fileFromBytes('broken.fig', new Uint8Array([1, 2, 3])))
    expect(ok).toBe(false)
    expect(controller.state.openError).toMatch(/can’t open/i)
    expect(controller.state.id).toBe('doc-live')
    expect(controller.state.title).toBe('Live Design')
    expect(controller.state.status).toBe('saved')
    expect(editor.graph).toBe(graphBefore)
    expect(replaceState).toHaveBeenCalledTimes(1)

    // Subsequent edits still autosave normally under doc-live!
    editor.graph.createNode('TEXT', frame.id, { text: 'After Corrupt Open', width: 100, height: 30 })
    editor.state.sceneVersion++
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS)
    await flushMicrotasks()

    const stored = await store.load('doc-live')
    expect(stored?.meta.revision).toBe(2)
    expect(controller.state.status).toBe('saved')

    controller.dispose()
  })

  test('Save as file and autosave never overlap in either order', async () => {
    stubBrowserWindow()
    const { idb } = createStubIndexedDB()
    const store = createBrowserStore(idb)
    const editor = makeFakeEditor('Overlap Test')

    let activeWrites = 0
    let maxConcurrent = 0
    const gates = [deferred<Uint8Array>(), deferred<Uint8Array>(), deferred<Uint8Array>(), deferred<Uint8Array>()]
    let gateIndex = 0
    vi.spyOn(engine, 'serializeDocument').mockImplementation(async () => {
      activeWrites++
      maxConcurrent = Math.max(maxConcurrent, activeWrites)
      const gate = gates[gateIndex++]!
      try { return await gate.promise } finally { activeWrites-- }
    })

    const written: Uint8Array[] = []
    ;(window as unknown as { showSaveFilePicker: unknown }).showSaveFilePicker = vi.fn(async () => ({
      createWritable: async () => ({
        write: async (bytes: Uint8Array) => { written.push(bytes) },
        close: async () => {},
      }),
    }))

    const controller = createAutosaveController(editor, { store, createId: () => 'doc-q' })
    controller.markReady({ title: 'Overlap Test' })

    // Direction 1: autosave starts, then Save as file is requested mid-autosave.
    editor.state.sceneVersion = 1
    const auto1 = controller.saveNow()
    await flushMicrotasks()
    expect(activeWrites).toBe(1)

    const export1 = controller.saveAsFile()
    await flushMicrotasks()
    expect(activeWrites).toBe(1) // Save as file waits for autosave!
    expect(written).toHaveLength(0)

    gates[0]!.resolve(new Uint8Array([1]))
    await auto1
    await flushMicrotasks()
    expect(activeWrites).toBe(1) // Now Save as file is running!

    gates[1]!.resolve(new Uint8Array([2]))
    expect(await export1).toBe(true)
    expect(written).toHaveLength(1)

    // Direction 2: Save as file starts, then autosave is requested mid-export.
    const export2 = controller.saveAsFile()
    await flushMicrotasks()
    expect(activeWrites).toBe(1)

    editor.state.sceneVersion = 2
    const auto2 = controller.saveNow()
    await flushMicrotasks()
    expect(activeWrites).toBe(1) // Autosave waits for Save as file!

    gates[2]!.resolve(new Uint8Array([3]))
    await export2
    await flushMicrotasks()
    gates[3]!.resolve(new Uint8Array([4]))
    await auto2

    expect(maxConcurrent).toBe(1)
    expect(written).toHaveLength(2)
    expect((await store.load('doc-q'))?.meta.revision).toBe(2)

    controller.dispose()
  })

  test('Save as file opens the picker as window.showSaveFilePicker before serializing, and falls back to link download', async () => {
    const { win } = stubBrowserWindow()
    const { idb } = createStubIndexedDB()
    const store = createBrowserStore(idb)
    const editor = makeFakeEditor('My Poster')

    const order: string[] = []
    const serializeSpy = vi.spyOn(engine, 'serializeDocument').mockImplementation(async () => {
      order.push('serialize')
      return new Uint8Array([7, 8, 9])
    })

    // Enforce calling on window (never detached): `this` MUST be `window`.
    ;(win as unknown as Window).showSaveFilePicker = async function (this: unknown, opts) {
      expect(this).toBe(window)
      expect(opts?.suggestedName).toBe('My Poster.fig')
      order.push('picker')
      return {
        createWritable: async () => ({
          write: async () => { order.push('write') },
          close: async () => { order.push('close') },
        }),
      }
    }

    const controller = createAutosaveController(editor, { store, initialTitle: 'My Poster' })
    expect(await controller.saveAsFile()).toBe(true)
    expect(order).toEqual(['picker', 'serialize', 'write', 'close'])

    // Cancelling the picker skips serializing and leaves no error.
    serializeSpy.mockClear()
    ;(win as unknown as Window).showSaveFilePicker = async function () {
      const err = new Error('User cancelled')
      err.name = 'AbortError'
      throw err
    }
    expect(await controller.saveAsFile()).toBe(false)
    expect(serializeSpy).not.toHaveBeenCalled()
    expect(controller.state).toMatchObject({ exportErrors: [], filesSaved: 1 })

    // Fallback when showSaveFilePicker is absent: downloads via link.
    delete (win as unknown as Window).showSaveFilePicker
    const link = { href: '', download: '', click: vi.fn(), remove: vi.fn() }
    vi.stubGlobal('document', { createElement: () => link, body: { append: vi.fn() } })
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fig')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    expect(await controller.saveAsFile()).toBe(true)
    expect(createUrl).toHaveBeenCalledTimes(1)
    expect(link.download).toBe('My Poster.fig')
    expect(link.click).toHaveBeenCalledTimes(1)
    expect(controller.state.filesSaved).toBe(2)

    controller.dispose()
  })

  test('reloading ?doc=<id> restores the design with its stored title and job', async () => {
    stubBrowserWindow()
    const { idb } = createStubIndexedDB()
    const store = createBrowserStore(idb)

    const editor1 = makeEditor()
    const frame = editor1.graph.createNode('FRAME', editor1.state.currentPageId, { name: 'RootFrame', width: 1080, height: 1080 })
    editor1.graph.createNode('TEXT', frame.id, { text: 'Hello Reload', width: 300, height: 50 })
    const first = createAutosaveController(editor1, { store, initialTitle: 'Flyer', initialJob: 'flyer', createId: () => 'doc-reload' })
    first.markReady({ title: 'Flyer', job: 'flyer' })
    first.setTitle('Bake Sale Flyer')
    await first.saveNow()
    first.dispose()

    // Fresh editor simulates reloading /editor/?doc=doc-reload.
    const editor2 = makeEditor()
    const second = createAutosaveController(editor2, { store })
    expect(await second.restore('doc-reload')).toBe(true)
    expect(second.state.id).toBe('doc-reload')
    expect(second.state.title).toBe('Bake Sale Flyer')
    expect(editor2.state.documentName).toBe('Bake Sale Flyer')
    expect(second.state.job).toBe('flyer')
    expect(second.state.status).toBe('saved')
    expect([...editor2.graph.nodes.values()].some((node) => node.text === 'Hello Reload')).toBe(true)

    // Further edits keep the restored title and job.
    editor2.state.sceneVersion++
    await second.saveNow()
    expect((await store.load('doc-reload'))?.meta).toMatchObject({ name: 'Bake Sale Flyer', job: 'flyer', revision: 2 })

    second.dispose()
  })

  test('autosaves 1.5 s after the last edit, at most 10 s during constant editing, and recovers via Retry on error', async () => {
    vi.useFakeTimers()
    stubBrowserWindow()
    const stub = createStubIndexedDB()
    const store = createBrowserStore(stub.idb)
    const saveSpy = vi.spyOn(store, 'save')
    vi.spyOn(engine, 'serializeDocument').mockResolvedValue(new Uint8Array([1, 2]))

    const editor = makeFakeEditor('Timed')
    const controller = createAutosaveController(editor, { store, createId: () => 'doc-timed' })
    // New design does NOT save before its first edit.
    controller.markReady({ title: 'Timed' })
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MAX_WAIT_MS)
    expect(saveSpy).not.toHaveBeenCalled()

    // Debounce: 1.5 s after last edit.
    editor.state.sceneVersion = 1
    expect(controller.state.status).toBe('unsaved')
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS - 1)
    expect(saveSpy).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await flushMicrotasks()
    expect(saveSpy).toHaveBeenCalledTimes(1)
    expect(controller.state.status).toBe('saved')

    // Max wait: constant edits every 1 s still save at 10 s.
    for (let s = 1; s <= 9; s++) {
      editor.state.sceneVersion++
      await vi.advanceTimersByTimeAsync(1000)
    }
    expect(saveSpy).toHaveBeenCalledTimes(1)
    editor.state.sceneVersion++
    await vi.advanceTimersByTimeAsync(1000)
    await flushMicrotasks()
    expect(saveSpy).toHaveBeenCalledTimes(2)

    // Storage failure shows §8 error and Retry recovers.
    vi.spyOn(console, 'error').mockImplementation(() => {})
    stub.failNextWrite = new Error('Disk full')
    editor.state.sceneVersion++
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS)
    await flushMicrotasks()
    expect(controller.state.status).toBe('error')
    expect(controller.state.saveError).toBe('Changes haven’t been saved in this browser.')

    await controller.saveNow()
    expect(controller.state.status).toBe('saved')
    expect(controller.state.saveError).toBeNull()

    controller.dispose()
  })

  test('failed browser save before Open aborts Open so unsaved work is not discarded', async () => {
    stubBrowserWindow()
    const failingStore: BrowserStore = {
      load: async () => null,
      list: async () => [],
      readPreview: async () => null, savePreview: async () => {},
      save: async () => { throw new Error('QuotaExceededError') },
    }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(engine, 'serializeDocument').mockResolvedValue(new Uint8Array([1]))
    const openSpy = vi.spyOn(engine, 'openFigBytes')

    const editor = makeFakeEditor('Unsaved Work')
    const controller = createAutosaveController(editor, { store: failingStore })
    controller.markReady({ title: 'Unsaved Work' })
    editor.state.sceneVersion = 1

    expect(await controller.openFile(fileFromBytes('other.fig', new Uint8Array([5])))).toBe(false)
    expect(openSpy).not.toHaveBeenCalled()
    expect(controller.state.status).toBe('error')

    controller.dispose()
  })
})

function readyDesign() {
  const browser = stubBrowserWindow()
  const stub = createStubIndexedDB()
  const store = createBrowserStore(stub.idb)
  const editor = makeEditor()
  const ids = ['first', 'second', 'third']
  const controller = createAutosaveController(editor, { store, createId: () => ids.shift()!, initialTitle: 'Draft' })
  controller.markReady()
  return { ...browser, stub, store, editor, controller }
}

/** What a design holds, as reopened from its saved or exported bytes. */
async function textsIn(bytes: Uint8Array) {
  const { graph } = await reopened(bytes)
  return [...graph.nodes.values()].filter(node => node.type === 'TEXT').map(node => node.text)
}
async function reopened(bytes: Uint8Array) {
  const editor = makeEditor()
  await engine.openFigBytes(editor, bytes)
  return editor
}

test('while a file opens the open design takes no edits, and its last save holds everything made before', async () => {
  const { editor, controller, store } = readyDesign()
  const bytes = await serializeDocument(makeEditor())
  const edit = () => editor.createShape('TEXT', 0, 0, 10, 10)
  const refused: string[] = []
  const during = (step: string) => { try { edit() } catch { refused.push(step) } }
  const save = store.save
  vi.spyOn(store, 'save').mockImplementation(input => { during(`save ${input.id}`); return save(input) })
  const open = engine.openFigBytes
  vi.spyOn(engine, 'openFigBytes').mockImplementationOnce((...args) => { const opening = open(...args); during('parse'); return opening })
  editor.graph.createNode('TEXT', editor.state.currentPageId, { text: 'Made just before' })
  editor.state.sceneVersion++
  expect(await controller.openFile({ name: 'Next.fig', size: bytes.byteLength, async arrayBuffer() { during('read'); return new Uint8Array(bytes).buffer } })).toBe(true)
  expect(refused).toEqual(['save first', 'read', 'parse'])
  expect(await textsIn((await store.load('first'))!.bytes)).toEqual(['Made just before'])
  expect(edit).not.toThrow()
  controller.dispose()
})

test('a file that can’t be read or opened gives the design back, editable and still saved', async () => {
  const { editor, controller, store } = readyDesign()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await controller.saveNow()
  for (const file of [
    { name: 'Gone.fig', size: 1, arrayBuffer: async () => { throw new Error('NotReadableError') } },
    fileFromBytes('Broken.fig', new Uint8Array([1])),
  ]) {
    expect(await controller.openFile(file)).toBe(false)
    expect(controller.state).toMatchObject({ phase: 'ready', status: 'saved', openError: expect.any(String) })
  }
  await controller.flush()
  expect((await store.load('first'))?.meta.revision).toBe(1)
  expect(() => editor.createShape('TEXT', 0, 0, 10, 10)).not.toThrow()
  expect(controller.state.status).toBe('unsaved')
  controller.dispose()
})

test('leaving asks while an Open is still saving the last edits, and no longer once they are in', async () => {
  const { controller, store, win } = readyDesign()
  const bytes = await serializeDocument(makeEditor())
  const asks = () => win.dispatch('beforeunload').defaultPrevented
  const save = store.save
  const asked: boolean[] = []
  vi.spyOn(store, 'save').mockImplementationOnce(input => { asked.push(asks()); return save(input) })
  controller.setTitle('Last edit')
  await controller.openFile({ name: 'Next.fig', size: bytes.byteLength, async arrayBuffer() { asked.push(asks()); return new Uint8Array(bytes).buffer } })
  expect(asked).toEqual([true, false])
  controller.dispose()
})

test('a failed last save cancels the Open and keeps the edited design', async () => {
  const { editor, controller, stub } = readyDesign()
  const original = editor.graph
  const bytes = await serializeDocument(makeEditor())
  vi.spyOn(console, 'error').mockImplementation(() => {})
  controller.setTitle('Last edit')
  stub.failNextWrite = new Error('Quota')
  expect(await controller.openFile(fileFromBytes('Next.fig', bytes))).toBe(false)
  expect(editor.graph).toBe(original)
  expect(controller.state).toMatchObject({ phase: 'ready', title: 'Last edit', status: 'error', saveError: expect.any(String) })
  controller.dispose()
})

test('a path still being drawn keeps the design unsaved, and saving, exporting or leaving finishes it', async () => {
  const { editor, controller, store, win } = readyDesign()
  const draw = (at: number) => { editor.setTool('PEN'); editor.penAddVertex(at, 0); editor.penAddVertex(at + 40, 40) }
  const paths = async (bytes: Uint8Array) => [...(await reopened(bytes)).graph.nodes.values()].filter(node => node.type === 'VECTOR').length

  draw(0)
  await controller.flush()
  expect(controller.state.status).toBe('unsaved')
  expect(win.dispatch('beforeunload').defaultPrevented).toBe(true)
  expect(editor.state.penState?.vertices).toHaveLength(2)

  await controller.saveNow()
  expect(controller.state.status).toBe('saved')
  expect(await paths((await store.load('first'))!.bytes)).toBe(1)

  draw(100)
  const write = vi.fn(async (_: Uint8Array) => {})
  window.showSaveFilePicker = async () => ({ createWritable: async () => ({ write, close: async () => {} }) })
  await controller.saveAsFile()
  expect(await paths(write.mock.calls[0]![0])).toBe(2)

  draw(200)
  win.dispatch('pagehide')
  await controller.flush()
  expect(await paths((await store.load('first'))!.bytes)).toBe(3)

  draw(300)
  expect(await controller.openFile(fileFromBytes('Next.fig', await serializeDocument(makeEditor())))).toBe(true)
  expect(await paths((await store.load('first'))!.bytes)).toBe(4)
  expect(controller.state.status).toBe('saved')
  controller.dispose()
})

test('a new canvas, which has the page laid out again, leaves an untouched design untouched, and the next edit counts', async () => {
  const { editor, controller, store } = readyDesign()
  const [kit, renderer] = [{}, {}] as Parameters<typeof editor.setCanvasKit>
  const edit = () => editor.createShape('RECTANGLE', 0, 0, 10, 10)
  for (const edits of [() => {}, edit]) {
    edits()
    await controller.flush()
    const { sceneVersion } = editor.state
    const { status } = controller.state
    const saves = vi.spyOn(store, 'save')
    editor.setCanvasKit(kit, renderer)
    editor.removeCanvasRenderer(renderer)
    expect(editor.state.sceneVersion).toBeGreaterThan(sceneVersion)
    expect(controller.state.status).toBe(status)
    await controller.flush()
    expect(saves).not.toHaveBeenCalled()
    saves.mockRestore()
  }
  edit()
  expect(controller.state.status).toBe('unsaved')
  // What waits to be saved still does.
  editor.setCanvasKit(kit, renderer)
  expect(controller.state.status).toBe('unsaved')
  controller.dispose()
})

test('words being typed into text that shows a variable are in the save, though Done isn’t pressed', async () => {
  const { editor, controller, store } = readyDesign()
  const [kit, renderer] = [{}, {}] as Parameters<typeof editor.setCanvasKit>
  editor.setCanvasKit(kit, renderer)
  editor.removeCanvasRenderer(renderer)
  const { graph, state } = editor
  const word = graph.createVariable('Word', 'STRING', graph.createCollection('Brand').id, 'Before')
  const text = graph.createNode('TEXT', state.currentPageId, { name: 'Words', text: 'Before' })
  editor.bindVariable(text.id, 'text', word.id)
  editor.startTextEditing(text.id)
  editor.textEditor!.selectAll()
  editor.textEditor!.insert('After', text)
  editor.updateTextEditNode(text.id, { text: 'After' })
  await controller.flush()
  expect(controller.state.status).toBe('saved')
  const { graph: kept } = await reopened((await store.load('first'))!.bytes)
  expect([...kept.nodes.values()].find(node => node.name === 'Words')?.text).toBe('After')
  expect(state.editingTextId).toBe(text.id)
  controller.dispose()
})

test('a change to a path being edited keeps the design unsaved until saving, exporting, hiding, leaving or Open puts it in', async () => {
  const { editor, controller, store, win, doc } = readyDesign()
  const points = async (bytes: Uint8Array) => [...(await reopened(bytes)).graph.nodes.values()].find(node => node.type === 'VECTOR')?.vectorNetwork?.vertices.length
  const saved = async () => points((await store.load('first'))!.bytes)
  editor.setTool('PEN')
  for (let at = 0; at < 8; at++) editor.penAddVertex(at * 40, at % 2 * 40)
  editor.penCommit(false)
  editor.enterNodeEditMode(editor.getSelectedNode()!.id)
  const dropEnd = () => { editor.nodeEditSelectVertex(0, false); editor.nodeEditDeleteSelected() }
  await controller.flush()
  expect(controller.state.status).toBe('saved')

  dropEnd()
  await controller.flush()
  expect(controller.state.status).toBe('unsaved')
  expect(win.dispatch('beforeunload').defaultPrevented).toBe(true)
  await controller.saveNow()
  expect(controller.state.status).toBe('saved')
  expect(await saved()).toBe(7)
  expect(editor.state.nodeEditState).not.toBeNull()

  dropEnd()
  const write = vi.fn(async (_: Uint8Array) => {})
  window.showSaveFilePicker = async () => ({ createWritable: async () => ({ write, close: async () => {} }) })
  await controller.saveAsFile()
  expect(await points(write.mock.calls[0]![0])).toBe(6)

  dropEnd()
  doc.hide()
  await controller.flush()
  expect(await saved()).toBe(5)

  dropEnd()
  win.dispatch('pagehide')
  await controller.flush()
  expect(await saved()).toBe(4)

  // Lining points up only repaints.
  editor.nodeEditSelectVertex(0, false)
  editor.nodeEditSelectVertex(1, true)
  editor.nodeEditAlignVertices('vertical', 'min')
  expect(controller.state.status).toBe('unsaved')

  dropEnd()
  expect(await controller.openFile(fileFromBytes('Next.fig', await serializeDocument(makeEditor())))).toBe(true)
  expect(await saved()).toBe(3)
  controller.dispose()
})

test('a path that can’t be kept doesn’t stop the rest from being saved', async () => {
  const { editor, controller, store } = readyDesign()
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  editor.graph.createNode('TEXT', editor.state.currentPageId, { text: 'Kept' })
  editor.setTool('PEN')
  editor.penAddVertex(0, 0)
  editor.penAddVertex(40, 40)
  vi.spyOn(editor, 'penCommit').mockImplementation(() => { throw new Error('Path') })
  await controller.saveNow()
  expect(await textsIn((await store.load('first'))!.bytes)).toEqual(['Kept'])
  expect(controller.state.status).toBe('unsaved')
  expect(error).toHaveBeenCalledWith('design.path.keep_failed', expect.any(Error))
  controller.dispose()
})

test.each([
  { how: 'fails', keep: () => { throw new Error('Path') } },
  { how: 'does nothing', keep: () => {} },
])('Save as file writes no file while keeping the path in progress $how, and Retry writes it whole', async ({ keep }) => {
  const { editor, controller } = readyDesign()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  editor.setTool('PEN')
  editor.penAddVertex(0, 0)
  editor.penAddVertex(40, 40)
  vi.spyOn(editor, 'penCommit').mockImplementationOnce(keep)
  const write = vi.fn(async (_: Uint8Array) => {})
  const picker = vi.fn(async () => ({ createWritable: async () => ({ write, close: async () => {} }) }))
  window.showSaveFilePicker = picker
  expect(await controller.saveAsFile()).toBe(false)
  expect(picker).not.toHaveBeenCalled()
  expect(controller.state.exportErrors).toEqual([{ id: expect.any(Number), message: expect.stringContaining('path in progress') }])
  expect(await controller.retryExport(controller.state.exportErrors[0]!.id)).toBe(true)
  expect([...(await reopened(write.mock.calls[0]![0])).graph.nodes.values()].some(node => node.type === 'VECTOR')).toBe(true)
  expect(controller.state.exportErrors).toEqual([])
  controller.dispose()
})

test('Open leaves the design alone while the path in progress can’t be kept, and opens the file once it can', async () => {
  const { editor, controller, store } = readyDesign()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const file = fileFromBytes('Next.fig', await serializeDocument(makeEditor()))
  const { graph } = editor
  editor.setTool('PEN')
  editor.penAddVertex(0, 0)
  editor.penAddVertex(40, 40)
  vi.spyOn(editor, 'penCommit').mockImplementationOnce(() => {})
  expect(await controller.openFile(file)).toBe(false)
  expect(editor.graph).toBe(graph)
  expect(editor.state.penState?.vertices).toHaveLength(2)
  expect(controller.state).toMatchObject({ phase: 'ready', openError: expect.stringContaining('edit in progress') })
  expect(await controller.openFile(file)).toBe(true)
  expect([...(await reopened((await store.load('first'))!.bytes)).graph.nodes.values()].some(node => node.type === 'VECTOR')).toBe(true)
  controller.dispose()
})

test('a file that finishes late leaves the alert of a later one, whose path it lacks', async () => {
  const { editor, controller } = readyDesign()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const [writing, written] = [deferred(), deferred()]
  window.showSaveFilePicker = async () => ({ createWritable: async () => ({ write: () => { writing.resolve(); return written.promise }, close: async () => {} }) })
  const first = controller.saveAsFile()
  await writing.promise
  editor.setTool('PEN')
  editor.penAddVertex(0, 0)
  editor.penAddVertex(40, 40)
  vi.spyOn(editor, 'penCommit').mockImplementationOnce(() => {})
  expect(await controller.saveAsFile()).toBe(false)
  written.resolve()
  expect(await first).toBe(true)
  expect(controller.state.exportErrors).toHaveLength(1)
  expect(await controller.retryExport(controller.state.exportErrors[0]!.id)).toBe(true)
  expect(controller.state.exportErrors).toEqual([])
  controller.dispose()
})

test('a path kept at fractions of a pixel on a turned layer counts as saved, and saving again adds no Undo step', async () => {
  const { editor, controller } = readyDesign()
  editor.setTool('PEN')
  for (let at = 0; at < 5; at++) editor.penAddVertex(at * 33.37 + 0.1, at % 2 * 41.3 + 0.7)
  editor.penCommit(false)
  const path = editor.getSelectedNode()!
  editor.updateNode(path.id, { rotation: 33.3, x: 10.1, y: 1234.7 })
  editor.enterNodeEditMode(path.id)
  editor.nodeEditSelectVertex(0, false)
  editor.nodeEditDeleteSelected()
  await controller.saveNow()
  expect(controller.state.status).toBe('saved')
  const step = vi.fn()
  editor.onEditorEvent('history:changed', step)
  await controller.saveNow()
  expect(step).not.toHaveBeenCalled()
  controller.dispose()
})

test.each(['zoomToFit', 'releaseGraphResources', 'replaceGraph'] as const)('a failure in %s after replacement never writes to the previous id', async method => {
  const { editor, controller, store, url } = readyDesign()
  await controller.saveNow()
  const before = await store.load('first')
  const error = new Error(method)
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const replace = editor.replaceGraph
  if (method === 'replaceGraph') vi.spyOn(editor, method).mockImplementationOnce(graph => { replace(graph); throw error })
  else vi.spyOn(editor, method).mockImplementationOnce(() => { throw error })
  expect(await controller.openFile(fileFromBytes('Next.fig', await serializeDocument(makeEditor())))).toBe(true)
  expect(log).toHaveBeenCalledWith(expect.any(String), error)
  editor.state.sceneVersion++
  await controller.saveNow()
  expect(url()).toBe('/editor/?doc=second')
  expect((await store.load('second'))?.meta.name).toBe('Next')
  expect(await store.load('first')).toEqual(before)
  controller.dispose()
})

test('Open reports a failed store, protects the new design and updates the old URL only on Retry', async () => {
  const { controller, store, stub, url, win } = readyDesign()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await controller.saveNow()
  const disk = makeEditor()
  disk.graph.createNode('TEXT', disk.state.currentPageId, { text: 'Keep me' })
  stub.failNextWrite = new Error('Full')
  expect(await controller.openFile(fileFromBytes('Next.fig', await serializeDocument(disk)))).toBe(false)
  expect(controller.state.status).toBe('error')
  expect(controller.state.saveError).toContain('haven’t been saved')
  expect(url()).toBe('/editor/?doc=first')
  expect(win.dispatch('beforeunload').defaultPrevented).toBe(true)
  await controller.saveNow()
  expect(controller.state.status).toBe('saved')
  expect(url()).toBe('/editor/?doc=' + controller.state.id)
  expect((await store.load('first'))?.meta).toMatchObject({ name: 'Draft', revision: 1 })
  const reopened = makeEditor()
  await engine.openFigBytes(reopened, (await store.load(controller.state.id!))!.bytes)
  expect([...reopened.graph.nodes.values()].some(node => node.text === 'Keep me')).toBe(true)
  controller.dispose()
})

test('Save as file keeps the chosen graph and its archive when Open finishes before the picker', async () => {
  const { controller, editor } = readyDesign()
  const source = makeEditor()
  source.graph.createNode('TEXT', source.state.currentPageId, { text: 'Chosen' })
  source.graph.createNode('TEXT', source.graph.addPage('Other page').id, { text: 'Also chosen' })
  await controller.openFile(fileFromBytes('Chosen.fig', await serializeDocument(source)))
  const chosen = editor.graph
  const release = vi.spyOn(editor, 'releaseGraphResources')
  const picker = deferred()
  const write = vi.fn()
  window.showSaveFilePicker = async () => {
    await picker.promise
    return { createWritable: async () => ({ write, close: async () => {} }) }
  }
  const saving = controller.saveAsFile()
  await controller.openFile(fileFromBytes('Other.fig', await serializeDocument(makeEditor())))
  const releasedEarly = release.mock.calls.some(([graph]) => graph === chosen)
  picker.resolve()
  expect(await saving).toBe(true)
  const exported = makeEditor()
  await engine.openFigBytes(exported, write.mock.calls[0]![0])
  expect([...exported.graph.nodes.values()].some(node => node.text === 'Chosen')).toBe(true)
  expect(exported.graph.getPages()).toHaveLength(2)
  expect(releasedEarly).toBe(false)
  expect(release).toHaveBeenCalledWith(chosen)
  controller.dispose()
})

test('beforeunload asks only while edits are outstanding, including during writes and after errors', async () => {
  const { editor, controller, win, stub } = readyDesign()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const asks = () => win.dispatch('beforeunload').defaultPrevented
  expect(asks()).toBe(false)
  controller.setTitle('New name')
  expect(asks()).toBe(true)
  stub.failNextWrite = new Error('Quota')
  const saving = controller.saveNow()
  await Promise.resolve()
  expect(asks()).toBe(true)
  await saving
  expect(asks()).toBe(true)
  await controller.saveNow()
  expect(asks()).toBe(false)
  editor.state.sceneVersion++
  expect(asks()).toBe(true)
  controller.dispose()
  expect(asks()).toBe(false)
})

test('renaming while the conflict copy is written keeps the new title on the canvas and in storage', async () => {
  const { controller, editor, store } = readyDesign()
  const save = store.save
  vi.spyOn(store, 'save').mockResolvedValueOnce({ status: 'conflict', currentRevision: 1 })
    .mockImplementationOnce(input => {
      controller.setTitle('Renamed')
      return save(input)
    })
  await controller.saveNow()
  await controller.flush()
  expect(controller.state.title).toBe('Renamed')
  expect(editor.state.documentName).toBe('Renamed')
  expect((await store.load('second'))?.meta.name).toBe('Renamed')
  controller.dispose()
})

test('a failed file export and successful retry both leave the browser warning visible', async () => {
  const { controller, stub } = readyDesign()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  controller.setTitle('Unsaved')
  stub.failNextWrite = new Error('Quota')
  await controller.saveNow()
  window.showSaveFilePicker = async () => { throw new Error('Picker failed') }
  expect(await controller.saveAsFile()).toBe(false)
  expect(controller.state.exportErrors).toHaveLength(1)
  window.showSaveFilePicker = async () => ({ createWritable: async () => ({ write: vi.fn(), close: vi.fn() }) })
  expect(await controller.saveAsFile()).toBe(true)
  expect(controller.state.exportErrors).toEqual([])
  expect(controller.state.saveError).toContain('haven’t been saved')
  await controller.saveNow()
  expect(controller.state.saveError).toBeNull()
  controller.dispose()
})

test.each([true, false, 'rejected'])('persistent storage is requested once after a successful write and logs %s', async answer => {
  const { controller, stub } = readyDesign()
  const persist = vi.fn(async () => {
    if (answer === 'rejected') throw new Error('Unavailable')
    return answer
  })
  vi.stubGlobal('navigator', { storage: { persist } })
  const log = vi.spyOn(console, 'info').mockImplementation(() => {})
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  stub.failNextWrite = new Error('Quota')
  await controller.saveNow()
  expect(persist).not.toHaveBeenCalled()
  expect(controller.state.persistent).toBeNull()
  await controller.saveNow()
  await controller.saveNow()
  expect(persist).toHaveBeenCalledOnce()
  expect(controller.state.persistent).toBe(answer === true)
  if (answer === 'rejected') expect(error).toHaveBeenCalledWith('design.storage.persist_failed', expect.any(Error))
  else expect(log).toHaveBeenCalledWith('design.storage.persist', answer)
  expect(controller.state.status).toBe('saved')
  controller.dispose()
})

test('designs kept as the app’s own files need no promise from the browser, and none is asked', async () => {
  stubBrowserWindow()
  const persist = vi.fn(async () => false)
  vi.stubGlobal('navigator', { storage: { persist } })
  const controller = createAutosaveController(makeEditor(), { store: { ...createBrowserStore(createStubIndexedDB().idb), lasting: true } })
  controller.markReady()
  expect(controller.state.persistent).toBeNull()
  await controller.saveNow()
  expect(controller.state).toMatchObject({ status: 'saved', persistent: true })
  expect(persist).not.toHaveBeenCalled()
  controller.dispose()
})

test('privacy explains inactivity eviction and the lasting file copy', () => {
  const privacy = readFileSync('privacy/index.html', 'utf8')
  expect(privacy).toMatch(/unused.*Safari.*7 days.*<em>Save as file<\/em>.*copy/)
})

test('the canvas takes no edits until a design is ready', async () => {
  stubBrowserWindow('?doc=saved')
  const store = createBrowserStore(createStubIndexedDB().idb)
  await store.save({ id: 'saved', name: 'Saved', job: null, bytes: await serializeDocument(makeEditor()), expectedRevision: 0 })
  const editor = makeEditor()
  const controller = createAutosaveController(editor, { store })
  const addText = () => editor.createShape('TEXT', 0, 0, 10, 10)
  expect(addText).toThrow(/read-only/)
  expect(await controller.restore('missing')).toBe(false)
  expect(addText).toThrow(/read-only/)
  const load = store.load
  vi.spyOn(store, 'load').mockImplementationOnce(id => { expect(addText).toThrow(/read-only/); return load(id) })
  expect(await controller.restore('saved')).toBe(true)
  expect(addText).not.toThrow()
  controller.dispose()
})

test('a design that wasn’t found leaves Open working, and the file starts a design of its own', async () => {
  const { url } = stubBrowserWindow('?doc=broken')
  const store = createBrowserStore(createStubIndexedDB().idb)
  await store.save({ id: 'broken', name: 'Precious', job: null, bytes: new Uint8Array([9]), expectedRevision: 0 })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const editor = makeEditor()
  const controller = createAutosaveController(editor, { store, createId: () => 'mine' })
  await controller.restore('broken')
  const reason = controller.state.loadError

  // A file that can't be read leaves the first reason standing beside its own.
  expect(await controller.openFile(fileFromBytes('Bad.fig', new Uint8Array([1])))).toBe(false)
  expect(controller.state).toMatchObject({ phase: 'failed', loadError: reason, openError: expect.any(String) })

  const opening = controller.openFile(fileFromBytes('Mine.fig', await serializeDocument(makeEditor())))
  expect(controller.state.phase).toBe('loading')
  expect(await controller.openFile(fileFromBytes('Second.fig', new Uint8Array([1])))).toBe(false)
  expect(await opening).toBe(true)
  expect(controller.state).toMatchObject({ phase: 'ready', status: 'saved', id: 'mine', title: 'Mine', loadError: null, openError: null })
  expect(url()).toBe('/editor/?doc=mine')
  expect([...(await store.load('broken'))!.bytes]).toEqual([9])
  editor.createShape('TEXT', 0, 0, 10, 10)
  await controller.flush()
  expect((await store.load('mine'))?.meta.revision).toBe(2)
  controller.dispose()
})

test.each((['dispose', 'markFailed'] as const).flatMap(stop => (['queue', 'last save', 'read', 'parse'] as const).map(at => ({ stop, at }))))(
  '$stop during the $at of an Open leaves the file out', async ({ stop, at }) => {
    const { editor, controller, store, replaceState } = readyDesign()
    await controller.saveNow()
    const bytes = await serializeDocument(makeEditor())
    const original = editor.graph
    const save = store.save
    vi.spyOn(store, 'save').mockImplementation(input => { if (at === 'last save') controller[stop](); return save(input) })
    const open = engine.openFigBytes
    vi.spyOn(engine, 'openFigBytes').mockImplementation((...args) => {
      const opening = open(...args)
      if (at === 'parse') controller[stop]()
      return opening
    })
    replaceState.mockClear()
    if (at === 'last save') controller.setTitle('Edited')
    const opening = controller.openFile({ name: 'Next.fig', size: bytes.byteLength, async arrayBuffer() {
      if (at === 'read') controller[stop]()
      return new Uint8Array(bytes).buffer
    } })
    if (at === 'queue') controller[stop]()
    expect(await opening).toBe(false)
    expect(editor.graph).toBe(original)
    // A last save that has begun still finishes: it holds the person's own work.
    expect((await store.load('first'))?.meta.name).toBe(at === 'last save' ? 'Edited' : 'Draft')
    expect(await store.load('second')).toBeNull()
    expect(replaceState).not.toHaveBeenCalled()
    controller.dispose()
  })

test.each(['markFailed', 'dispose'] as const)('%s as a file is put on the canvas never leaves it under the last design’s id', async stop => {
  const { editor, controller, store } = readyDesign()
  await controller.saveNow()
  const before = await store.load('first')
  const file = makeEditor()
  file.graph.createNode('TEXT', file.state.currentPageId, { text: 'From the file' })
  const bytes = await serializeDocument(file)
  editor.onEditorEvent('graph:replaced', () => controller[stop]())
  await controller.openFile(fileFromBytes('Next.fig', bytes))
  editor.state.sceneVersion++
  await controller.flush()
  expect(await store.load('first')).toEqual(before)
  if (stop === 'dispose') return expect(await store.load('second')).toBeNull()
  expect(controller.state).toMatchObject({ phase: 'failed', id: 'second', title: 'Next' })
  expect(await textsIn((await store.load('second'))!.bytes)).toEqual(['From the file'])
  controller.dispose()
})

test('a canvas that fails as a saved design is put on it takes no edits, and the design keeps its id', async () => {
  stubBrowserWindow('?doc=saved')
  const store = createBrowserStore(createStubIndexedDB().idb)
  await store.save({ id: 'saved', name: 'Saved', job: null, bytes: await serializeDocument(makeEditor()), expectedRevision: 0 })
  const editor = makeEditor()
  const controller = createAutosaveController(editor, { store })
  editor.onEditorEvent('graph:replaced', () => controller.markFailed())
  expect(await controller.restore('saved')).toBe(false)
  expect(controller.state).toMatchObject({ phase: 'failed', id: 'saved', title: 'Saved' })
  expect(() => editor.createShape('TEXT', 0, 0, 10, 10)).toThrow()
  controller.dispose()
})

test.each(['reads', 'fails'])('a stopped Open that %s after the next one starts changes nothing', async ends => {
  const { editor, controller, store } = readyDesign()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await controller.saveNow()
  const read = deferred<ArrayBuffer>()
  const bytes = await serializeDocument(makeEditor())
  const stopped = controller.openFile({ name: 'Stopped.fig', size: bytes.byteLength, arrayBuffer: () => read.promise })
  await flushMicrotasks()
  controller.markFailed()
  const original = editor.graph
  const chosen = controller.openFile(fileFromBytes('Chosen.fig', bytes))
  if (ends === 'reads') read.resolve(new Uint8Array(bytes).buffer)
  else read.reject(new Error('Gone'))
  expect(await stopped).toBe(false)
  expect(editor.graph).toBe(original)
  expect(await chosen).toBe(true)
  expect(controller.state).toMatchObject({ phase: 'ready', title: 'Chosen', id: 'second', openError: null })
  expect((await store.load('second'))?.meta.name).toBe('Chosen')
  controller.dispose()
})

test('a last save that fails as its Open is stopped is made again by Retry or the next Open', async () => {
  const { controller, store, stub } = readyDesign()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await controller.saveNow()
  const bytes = await serializeDocument(makeEditor())
  const save = store.save
  const stopAndFail = () => vi.spyOn(store, 'save').mockImplementationOnce(input => { controller.markFailed(); stub.failNextWrite = new Error('Quota'); return save(input) })
  controller.setTitle('First edit')
  stopAndFail()
  expect(await controller.openFile(fileFromBytes('Stopped.fig', bytes))).toBe(false)
  expect(controller.state).toMatchObject({ phase: 'failed', status: 'error', saveError: expect.any(String) })
  await controller.saveNow()
  expect((await store.load('first'))?.meta.name).toBe('First edit')
  expect(controller.state).toMatchObject({ status: 'saved', saveError: null })

  controller.setTitle('Second edit')
  stopAndFail()
  expect(await controller.openFile(fileFromBytes('Stopped.fig', bytes))).toBe(false)
  expect(await controller.openFile(fileFromBytes('Chosen.fig', bytes))).toBe(true)
  expect((await store.load('first'))?.meta.name).toBe('Second edit')
  expect(controller.state).toMatchObject({ phase: 'ready', id: 'second', title: 'Chosen' })
  controller.dispose()
})

test.each(['its last save', 'a save under way'])('a copy made by %s is shown before the file opens', async when => {
  const { editor, controller, store, url } = readyDesign()
  await controller.saveNow()
  await store.save({ id: 'first', name: 'Other tab', job: null, bytes: await serializeDocument(makeEditor()), expectedRevision: 1 })
  const file = fileFromBytes('Next.fig', await serializeDocument(makeEditor()))
  controller.setTitle('Mine')
  if (when === 'a save under way') void controller.flush()
  const original = editor.graph
  expect(await controller.openFile(file)).toBe(false)
  expect(editor.graph).toBe(original)
  expect(controller.state).toMatchObject({
    phase: 'ready', status: 'saved', id: 'second', title: 'Mine (copy)', openError: expect.stringContaining('copy'), notice: expect.stringContaining('“Mine (copy)”'),
  })
  expect(url()).toBe('/editor/?doc=second')
  expect(await controller.openFile(file)).toBe(true)
  expect(controller.state).toMatchObject({ id: 'third', title: 'Next', openError: null })
  expect((await store.load('second'))?.meta.name).toBe('Mine (copy)')
  controller.dispose()
})

test('a saved design stopped before its turn never comes back, nor stops the file opened instead', async () => {
  stubBrowserWindow('?doc=saved')
  const store = createBrowserStore(createStubIndexedDB().idb)
  const bytes = await serializeDocument(makeEditor())
  await store.save({ id: 'saved', name: 'Saved', job: null, bytes, expectedRevision: 0 })
  const controller = createAutosaveController(makeEditor(), { store, createId: () => 'mine' })
  const load = vi.spyOn(store, 'load')
  const restoring = controller.restore('saved')
  controller.markFailed()
  const opening = controller.openFile(fileFromBytes('Mine.fig', bytes))
  expect(await restoring).toBe(false)
  expect(load).not.toHaveBeenCalled()
  expect(await opening).toBe(true)
  expect(controller.state).toMatchObject({ phase: 'ready', id: 'mine', title: 'Mine' })
  // A design on the canvas is replaced only by Open, which saves it first.
  expect(await controller.restore('saved')).toBe(false)
  expect(controller.state).toMatchObject({ phase: 'ready', id: 'mine' })
  controller.dispose()
})

test.each(['dispose', 'markFailed'] as const)('%s while a saved design loads leaves it out', async stop => {
  stubBrowserWindow('?doc=saved')
  const store = createBrowserStore(createStubIndexedDB().idb)
  await store.save({ id: 'saved', name: 'Saved', job: null, bytes: await serializeDocument(makeEditor()), expectedRevision: 0 })
  const editor = makeEditor()
  const original = editor.graph
  const controller = createAutosaveController(editor, { store })
  const load = store.load
  vi.spyOn(store, 'load').mockImplementationOnce(id => { controller[stop](); return load(id) })
  expect(await controller.restore('saved')).toBe(false)
  expect(editor.graph).toBe(original)
  expect(controller.state).toMatchObject({ id: null, phase: stop === 'dispose' ? 'loading' : 'failed' })
  controller.dispose()
})

test.each(['picker', 'read'])('an editor closed during the %s of Save as file writes no file', async at => {
  const { controller } = readyDesign()
  const read = engine.serializeDocument
  const reading = vi.spyOn(engine, 'serializeDocument').mockImplementation(source => { controller.dispose(); return read(source) })
  const createWritable = vi.fn()
  window.showSaveFilePicker = async () => { if (at === 'picker') controller.dispose(); return { createWritable } }
  expect(await controller.saveAsFile()).toBe(false)
  expect(reading).toHaveBeenCalledTimes(at === 'read' ? 1 : 0)
  expect(createWritable).not.toHaveBeenCalled()
})

test('Save as file on a closed editor opens no dialog and ends no path', async () => {
  const { editor, controller } = readyDesign()
  editor.setTool('PEN')
  editor.penAddVertex(0, 0)
  editor.penAddVertex(40, 40)
  controller.dispose()
  window.showSaveFilePicker = vi.fn()
  expect(await controller.saveAsFile()).toBe(false)
  expect(window.showSaveFilePicker).not.toHaveBeenCalled()
  expect(editor.state.penState?.vertices).toHaveLength(2)
})

test('an editor closed while its design is being read out writes nothing: its pictures may be gone', async () => {
  const { editor, controller, store } = readyDesign()
  await controller.saveNow()
  const read = engine.serializeDocument
  vi.spyOn(engine, 'serializeDocument').mockImplementationOnce(source => { controller.dispose(); return read(source) })
  editor.state.sceneVersion++
  await controller.flush()
  expect((await store.load('first'))?.meta.revision).toBe(1)
})

test('Retry after a failed address update sets it before saying Saved', async () => {
  const { controller, replaceState, url, store } = readyDesign()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await controller.saveNow()
  replaceState.mockImplementationOnce(() => { throw new Error('SecurityError') })
  expect(await controller.openFile(fileFromBytes('Next.fig', await serializeDocument(makeEditor())))).toBe(false)
  expect(url()).toBe('/editor/?doc=first')
  expect(controller.state).toMatchObject({ id: 'second', status: 'error', saveError: expect.any(String) })
  await controller.saveNow()
  expect(url()).toBe('/editor/?doc=second')
  expect(controller.state).toMatchObject({ id: 'second', status: 'saved', saveError: null })
  expect(await store.load('third')).toBeNull()
  controller.dispose()
})

test('a text edit that can’t finish keeps the design open and doesn’t blame the file', async () => {
  const { editor, controller } = readyDesign()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const original = editor.graph
  vi.spyOn(editor, 'flushNudge').mockImplementationOnce(() => { throw new Error('Commit failed') })
  expect(await controller.openFile(fileFromBytes('Good.fig', await serializeDocument(makeEditor())))).toBe(false)
  expect(editor.graph).toBe(original)
  expect(controller.state.phase).toBe('ready')
  expect(controller.state.openError).toMatch(/edit in progress/)
  expect(controller.state.openError).not.toMatch(/valid \.fig/)
  controller.dispose()
})

test('Retry of a failed export writes the design it was asked for, with every page, after another opened', async () => {
  const { controller, editor } = readyDesign()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const source = makeEditor()
  source.graph.createNode('TEXT', source.state.currentPageId, { text: 'Chosen' })
  source.graph.createNode('TEXT', source.graph.addPage('Other page').id, { text: 'Also chosen' })
  await controller.openFile(fileFromBytes('Chosen.fig', await serializeDocument(source)))
  const chosen = editor.graph
  const release = vi.spyOn(editor, 'releaseGraphResources')
  const pickers = [deferred(), deferred(), deferred()]
  const write = vi.fn(async (_: Uint8Array) => {})
  const names: unknown[] = []
  window.showSaveFilePicker = async options => {
    await pickers[names.push(options?.suggestedName) - 1]!.promise
    return { createWritable: async () => ({ write, close: async () => {} }) }
  }
  const saving = controller.saveAsFile()
  await controller.openFile(fileFromBytes('Other.fig', await serializeDocument(makeEditor())))
  write.mockRejectedValueOnce(new Error('Disk full'))
  pickers[0]!.resolve()
  expect(await saving).toBe(false)
  expect(controller.state.exportErrors).toEqual([{ id: expect.any(Number), message: expect.stringContaining('“Chosen”') }])
  expect(release).not.toHaveBeenCalledWith(chosen)

  // The second dialog is still open when the first Retry has written its file.
  const { id } = controller.state.exportErrors[0]!
  for (const [at, retry] of [controller.retryExport(id), controller.retryExport(id)].entries()) {
    pickers[at + 1]!.resolve()
    expect(await retry).toBe(true)
    const exported = makeEditor()
    await engine.openFigBytes(exported, write.mock.calls.at(-1)![0])
    expect([...exported.graph.nodes.values()].some(node => node.text === 'Chosen')).toBe(true)
    expect(exported.graph.getPages()).toHaveLength(2)
    expect(release.mock.calls.some(([graph]) => graph === chosen)).toBe(at === 1)
  }
  expect(names).toEqual(['Chosen.fig', 'Chosen.fig', 'Chosen.fig'])
  expect(controller.state.exportErrors).toEqual([])
  controller.dispose()
})

test('Retry of a failed export writes the open design as it is now', async () => {
  const { controller, editor } = readyDesign()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const write = vi.fn(async (_: Uint8Array) => {})
  window.showSaveFilePicker = async () => ({ createWritable: async () => ({ write, close: async () => {} }) })
  write.mockRejectedValueOnce(new Error('Disk full'))
  expect(await controller.saveAsFile()).toBe(false)
  expect(controller.state.filesSaved).toBe(0)
  editor.graph.createNode('TEXT', editor.state.currentPageId, { text: 'Added since' })
  expect(await controller.retryExport(controller.state.exportErrors[0]!.id)).toBe(true)
  expect(controller.state.filesSaved).toBe(1)
  const exported = makeEditor()
  await engine.openFigBytes(exported, write.mock.calls.at(-1)![0])
  expect([...exported.graph.nodes.values()].some(node => node.text === 'Added since')).toBe(true)
  controller.dispose()
})

test('a failed export keeps its Retry when another file opens, fails to open or fails to export too', async () => {
  const { controller, editor } = readyDesign()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const write = vi.fn(async (_: Uint8Array) => {})
  const picker = vi.fn(async (_?: { suggestedName?: string }) => ({ createWritable: async () => ({ write, close: async () => {} }) }))
  window.showSaveFilePicker = picker
  editor.graph.createNode('TEXT', editor.state.currentPageId, { text: 'First design' })
  const first = editor.graph
  const release = vi.spyOn(editor, 'releaseGraphResources')

  write.mockRejectedValueOnce(new Error('Disk full'))
  await controller.saveAsFile()
  controller.setTitle('Renamed since')
  await controller.openFile(fileFromBytes('Broken.fig', new Uint8Array([1])))
  await controller.openFile(fileFromBytes('Next.fig', await serializeDocument(makeEditor())))
  write.mockRejectedValueOnce(new Error('Disk full'))
  await controller.saveAsFile()
  const [draft, next] = controller.state.exportErrors
  expect([draft?.message, next?.message]).toEqual([expect.stringContaining('“Draft”'), expect.stringContaining('“Next”')])
  expect(release).not.toHaveBeenCalledWith(first)

  controller.dismissExport(next!.id)
  expect(await controller.retryExport(draft!.id)).toBe(true)
  expect(await textsIn(write.mock.calls.at(-1)![0])).toEqual(['First design'])
  expect(picker.mock.calls.at(-1)![0]?.suggestedName).toBe('Renamed since.fig')
  expect(controller.state.exportErrors).toEqual([])
  expect(release).toHaveBeenCalledWith(first)
  controller.dispose()
})

test('an SVG opened over a design is a new design: none of the other’s pictures or Undo steps come along', async () => {
  const { editor, controller, store } = readyDesign()
  editor.graph.images.set('photo', new Uint8Array([1]))
  editor.createShape('RECTANGLE', 0, 0, 10, 10)
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="8"><rect width="12" height="8"/></svg>'
  expect(await controller.openFile(new File([svg], 'Mark.svg'))).toBe(true)
  expect(controller.state).toMatchObject({ id: 'second', title: 'Mark', status: 'saved', notice: null })
  expect(editor.undo.canUndo).toBe(false)
  const [first, second] = [makeEditor(), makeEditor()]
  await engine.openFigBytes(first, (await store.load('first'))!.bytes)
  await engine.openFigBytes(second, (await store.load('second'))!.bytes)
  expect(first.graph.getChildren(first.state.currentPageId)).toMatchObject([{ width: 10, height: 10 }])
  expect(second.graph.getChildren(second.state.currentPageId)).toMatchObject([{ width: 12, height: 8 }])
  expect(second.graph.images.size).toBe(0)
  controller.dispose()
})

test('a .fig with nothing on its page opens and says so', async () => {
  const { controller } = readyDesign()
  expect(await controller.openFile(fileFromBytes('Blank.fig', await serializeDocument(makeEditor())))).toBe(true)
  expect(controller.state).toMatchObject({ phase: 'ready', status: 'saved', notice: '“Blank” is open, but its only page, “Page 1”, is empty.' })
  controller.dispose()
})

test('a .fig that opens on an empty page names it and says there are more', async () => {
  const { controller } = readyDesign()
  const source = makeEditor()
  source.graph.updateNode(source.state.currentPageId, { name: 'Cover' })
  source.graph.createNode('RECTANGLE', source.graph.createNode('CANVAS', source.graph.rootId, { name: 'Inside' }).id)
  expect(await controller.openFile(fileFromBytes('Plan.fig', await serializeDocument(source)))).toBe(true)
  expect(controller.state.notice).toBe('“Plan” is open on its page “Cover”, which is empty. It has 2 pages.')
  controller.dispose()
})

test.each([
  { pages: 1, notice: null },
  { pages: 2, notice: '“Plan” is open on its page “Page 1”, which is empty. It has 2 pages.' },
])('a design of $pages empty page(s) opened again from Recent says so only when there are more', async ({ pages, notice }) => {
  const { controller, store } = readyDesign()
  const source = makeEditor()
  if (pages > 1) source.graph.createNode('CANVAS', source.graph.rootId, { name: 'Inside' })
  await store.save({ id: 'plan', name: 'Plan', job: null, bytes: await serializeDocument(source), expectedRevision: 0 })
  const again = createAutosaveController(makeEditor(), { store })
  expect(await again.restore('plan')).toBe(true)
  expect(again.state.notice).toBe(notice)
  again.dispose()
  controller.dispose()
})

test('an export that fails after its design was renamed and replaced is retried under the new name', async () => {
  const { controller } = readyDesign()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const written = deferred<void>()
  const picker = vi.fn(async (_?: { suggestedName?: string }) => ({ createWritable: async () => ({ write: () => written.promise, close: async () => {} }) }))
  window.showSaveFilePicker = picker
  const dialog = deferred<void>()
  picker.mockImplementationOnce(async () => { await dialog.promise; return { createWritable: async () => { throw new Error('Disk full') } } as never })
  const saving = controller.saveAsFile()
  controller.setTitle('Renamed')
  await controller.openFile(fileFromBytes('Next.fig', await serializeDocument(makeEditor())))
  dialog.resolve()
  expect(await saving).toBe(false)
  written.resolve()
  expect(await controller.retryExport(controller.state.exportErrors[0]!.id)).toBe(true)
  expect(picker.mock.calls.at(-1)![0]?.suggestedName).toBe('Renamed.fig')
  controller.dispose()
})

test('Recent captures once after each saved state, including the actual conflict copy and a newly opened file', async () => {
  const editor = makeEditor()
  const store = createBrowserStore(createStubIndexedDB().idb)
  const ids = ['original', 'copy', 'opened']
  const controller = createAutosaveController(editor, { store, createId: () => ids.shift()! })
  controller.markReady()
  const states: string[] = []
  vi.spyOn(await import('../engine/recent-preview.ts'), 'recentPreview').mockImplementation(() => {
    states.push(controller.state.status)
    return new Uint8Array([states.length])
  })
  const save = vi.spyOn(store, 'savePreview')
  await controller.saveNow()
  expect(save.mock.calls).toEqual([['original', 1, new Uint8Array([1])]])
  const original = (await store.load('original'))!
  await store.save({ ...original.meta, expectedRevision: 1, bytes: original.bytes })
  await controller.saveNow()
  expect(controller.state.id).toBe('copy')
  expect(await controller.openFile(fileFromBytes('Opened.fig', original.bytes))).toBe(true)
  expect(states).toEqual(['saved', 'saved', 'saved'])
  expect(save.mock.calls.slice(1)).toEqual([['copy', 1, new Uint8Array([2])], ['opened', 1, new Uint8Array([3])]])
  controller.dispose()
})

test.each(['edit', 'dispose', 'interaction', 'graph'])('a held save skips capture after %s', async change => {
  const editor = makeEditor()
  const store = createBrowserStore(createStubIndexedDB().idb)
  const controller = createAutosaveController(editor, { store })
  controller.markReady()
  const capture = vi.spyOn(await import('../engine/recent-preview.ts'), 'recentPreview').mockReturnValue(new Uint8Array([1]))
  await controller.saveNow()
  expect(capture).toHaveBeenCalledOnce()
  const { save } = store
  const hold = deferred()
  const writing = vi.spyOn(store, 'save').mockImplementationOnce(async input => { await hold.promise; return save(input) })
  const pending = controller.saveNow()
  await vi.waitFor(() => expect(writing).toHaveBeenCalledOnce(), { timeout: 10_000 })
  if (change === 'edit') editor.state.sceneVersion++
  if (change === 'dispose') controller.dispose()
  if (change === 'interaction') editor.beginInteractiveEdit()
  if (change === 'graph') vi.spyOn(editor, 'graph', 'get').mockReturnValue(makeEditor().graph)
  hold.resolve()
  await pending
  await controller.flush()
  expect(capture).toHaveBeenCalledTimes(change === 'edit' ? 2 : 1)
  if (change === 'edit') expect((await store.list())[0]!.revision).toBe(3)
  controller.dispose()
})

test('preview errors and a held preview leave the editable save and file recovery independent', async () => {
  stubBrowserWindow()
  const editor = makeEditor()
  const store = createBrowserStore(createStubIndexedDB().idb)
  const controller = createAutosaveController(editor, { store })
  controller.markReady()
  const failure = new Error('private')
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const held = deferred()
  vi.spyOn(await import('../engine/recent-preview.ts'), 'recentPreview')
    .mockImplementationOnce(() => { throw failure }).mockReturnValue(new Uint8Array([1]))
  vi.spyOn(store, 'savePreview').mockRejectedValueOnce(failure).mockReturnValueOnce(held.promise)
  for (let revision = 1; revision <= 3; revision++) {
    await controller.saveNow()
    expect(controller.state.status).toBe('saved')
    expect((await store.list())[0]?.revision).toBe(revision)
  }
  expect(log.mock.calls).toEqual([['design.preview.save_failed'], ['design.preview.save_failed']])
  vi.spyOn(store, 'save').mockRejectedValueOnce(failure)
  await controller.saveNow()
  expect(controller.state.saveError).toBe('Changes haven’t been saved in this browser.')
  const write = vi.fn(async () => {})
  window.showSaveFilePicker = async () => ({ createWritable: async () => ({ write, close: async () => {} }) })
  expect(await controller.saveAsFile()).toBe(true)
  expect(write).toHaveBeenCalledOnce()
  held.resolve()
  controller.dispose()
})

test('browser Save as file keeps writes to a handle in the queue so an older slow write cannot overwrite a newer save', async () => {
  stubBrowserWindow()
  const editor = makeEditor()
  const store = createBrowserStore(createStubIndexedDB().idb)
  const controller = createAutosaveController(editor, { store, initialTitle: 'Poster' })
  controller.markReady({ title: 'Poster' })

  const pageId = editor.state.currentPageId
  const imageHash = 'a'.repeat(40)
  const picture = editor.graph.createNode('RECTANGLE', pageId, {
    name: 'Hero photo',
    fills: [{ type: 'IMAGE', color: { r: 0, g: 0, b: 0, a: 1 }, visible: true, opacity: 1, imageHash, imageScaleMode: 'FILL' }],
  })
  editor.graph.images.set(imageHash, new Uint8Array(readFileSync('public/apple-touch-icon.png')))
  editor.state.sceneVersion++

  let onDisk: Uint8Array | null = null
  const firstWriteStarted = deferred()
  const finishFirstWrite = deferred()
  let writes = 0
  const handle = {
    createWritable: vi.fn(async () => {
      const turn = ++writes
      let buffered: Uint8Array | null = null
      return {
        async write(bytes: Uint8Array) {
          buffered = bytes
          if (turn === 1) {
            firstWriteStarted.resolve()
            await finishFirstWrite.promise
          }
        },
        async close() {
          onDisk = buffered
        },
      }
    }),
  }
  window.showSaveFilePicker = async () => handle

  const firstSave = controller.saveAsFile()
  await Promise.race([
    firstWriteStarted.promise,
    firstSave.then(() => { throw new Error('First save ended before writing to handle') }),
  ])

  // Remove the large picture and save again to the same file while the slow first write is still open.
  editor.graph.deleteNode(picture.id)
  editor.graph.images.delete(imageHash)
  editor.graph.createNode('TEXT', pageId, { name: 'After', text: 'Smaller version' })
  editor.state.sceneVersion++

  const secondSave = controller.saveAsFile()
  // Give an unqueued second save enough time to serialize and write while the first write is still open.
  await Promise.race([secondSave, new Promise(resolve => setTimeout(resolve, 500))])
  const firstBlockedSecond = handle.createWritable.mock.calls.length === 1
  finishFirstWrite.resolve()
  expect(await Promise.all([firstSave, secondSave])).toEqual([true, true])
  expect(firstBlockedSecond).toBe(true)
  expect(handle.createWritable).toHaveBeenCalledTimes(2)
  expect(onDisk).not.toBeNull()

  const reopened = makeEditor()
  await engine.openFigBytes(reopened, onDisk!)
  const names = [...reopened.graph.nodes.values()].map(node => node.name)
  expect(names).not.toContain('Hero photo')
  expect(names).toContain('After')
  expect(reopened.graph.images.has(imageHash)).toBe(false)
  controller.dispose()
})
