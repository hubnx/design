// @vitest-environment vue-client
import '../engine/test-assets.ts'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { nextTick, reactive, ref, markRaw } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { getTemplate } from '../templates/catalogue.ts'
import { createPendingFileStore } from '../pending-file.ts'
import { Feedback } from '../pages/feedback.ts'
import { createBrowserStore } from '../storage/browser-store.ts'
import { createStubIndexedDB } from '../storage/stub-idb.ts'
import { type Editor, createDesignEditor, downloadDimensions, exportDesign, hasOpenPath, keepOpenPath, UnreadableFileError, useEditor, useEditorKeyboard, waitForFonts } from '../engine/index.ts'
import * as easy from '../engine/easy.ts'
import { computerFontFamilies, userFontFamilies } from '../engine/user-fonts.ts'
import { fontFile } from '../../tests/helpers/font-file.ts'
import { appearanceBrowser } from '../../tests/helpers/appearance.ts'
import { click, findAll, mountComponent, textContent } from '../../tests/helpers/mount-component.ts'
import EditorApp from './EditorApp.vue'
import { FOLDS_STORAGE_KEY, PANEL_STORAGE_KEY } from './view.ts'

type HistoryListener = () => void

const openFeedback = vi.hoisted(() => vi.fn())
vi.mock('@hubnx/web-parts/feedback-dialog', () => ({ openFeedback }))

// Recent's pictures: none is drawn unless a test gives one, and storing it takes as long as the test holds it.
const picture = vi.hoisted(() => ({ png: null as Uint8Array<ArrayBuffer> | null, stored: Promise.resolve() }))
vi.mock('../engine/recent-preview.ts', () => ({ recentPreview: () => picture.png }))
vi.mock('../storage/design-store.ts', async () => {
  const { createBrowserStore } = await import('../storage/browser-store.ts')
  return {
    createDesignStore() {
      const store = createBrowserStore()
      return { ...store, savePreview: (...args: Parameters<typeof store.savePreview>) => picture.stored.then(() => store.savePreview(...args)) }
    },
  }
})

// The engine checks for a browser once, when its modules load.
vi.hoisted(() => { vi.stubGlobal('window', new EventTarget()) })

const phoneState = vi.hoisted(() => ({
  phone: null as 'ios' | 'android' | null,
  save: vi.fn<(file: File) => Promise<boolean>>(),
  share: vi.fn<(what: { files?: File[] }) => Promise<boolean>>(),
}))

vi.mock('@hubnx/phone', () => ({
  kept: null,
  get phone() { return phoneState.phone },
  save: (file: File) => phoneState.save(file),
  share: (what: { files?: File[] }) => phoneState.share(what),
}))

const state = vi.hoisted(() => ({
  listeners: new Map<string, Set<HistoryListener>>(),
  canUndo: false,
  canRedo: false,
  undoLabel: null as string | null,
  redoLabel: null as string | null,
}))

// The shell puts its own Undo over the editor's, so the tests watch the engine's from here.
const engineUndo = vi.hoisted(() => vi.fn())
const editor = vi.hoisted(() => ({
  state: null as unknown as {
    activeTool: string
    editingTextId: string | null
    selectedIds: Set<string>
    sceneVersion: number
    zoom: number
    documentName: string
    nodeEditState: null
    penState: null
    pencilState: null
    hostRestrictions: { readOnly: boolean }
  },
  graph: { flattenTree: () => [], getNode: () => undefined, closest: () => undefined },
  runTextEditStep: (change: () => void) => change(),
  flushNudge: () => {},
  undo: {
    settle: () => {},
    get canUndo() { return state.canUndo },
    get canRedo() { return state.canRedo },
    peekUndo: () => (state.undoLabel ? { label: state.undoLabel } : undefined),
    peekRedo: () => (state.redoLabel ? { label: state.redoLabel } : undefined),
  },
  onEditorEvent: vi.fn((event: string, listener: HistoryListener) => {
    const set = state.listeners.get(event) ?? new Set()
    set.add(listener)
    state.listeners.set(event, set)
    return () => set.delete(listener)
  }),
  createShape: vi.fn(),
  zoomToFit: vi.fn(),
  zoomToLevel: vi.fn(),
  zoomTo100: vi.fn(),
  setReadOnly: vi.fn(),
  setViewportChrome: vi.fn(),
  dispose: vi.fn(),
  undoAction: engineUndo,
  redoAction: vi.fn(),
  setTool: vi.fn((tool: string) => { editor.state.activeTool = tool }),
  startTextEditing: vi.fn((id: string) => { editor.state.editingTextId = id }),
  commitTextEdit: vi.fn(() => { editor.state.editingTextId = null }),
}))

const load = vi.hoisted(() => vi.fn())
const openFigBytes = vi.hoisted(() => vi.fn(async () => true))
const serializeDocument = vi.hoisted(() => vi.fn(async () => new Uint8Array([1])))
const selectedNode = ref<{ id: string; type: string; name: string; locked?: boolean } | null>(null)
const selectedCount = ref(0)
editor.state = reactive({
  activeTool: 'SELECT',
  editingTextId: null as string | null,
  selectedIds: new Set<string>(),
  sceneVersion: 0,
  zoom: 1,
  documentName: 'Untitled',
  nodeEditState: null,
  penState: null,
  pencilState: null,
  hostRestrictions: { readOnly: false },
})

vi.mock('../engine/index.ts', async () => ({
  ...await import('../engine/missing-fonts.ts'),
  createDesignEditor: vi.fn(() => ({ editor, page: { id: 'page' }, graph: editor.graph })),
  provideEditor: vi.fn(),
  useEditor: vi.fn(() => editor),
  listLayers: (editor: Editor) => engine.listLayers(editor),
  useSelectionState: () => ({ selectedNode, selectedCount }),
  pageColour: () => null,
  downloadDimensions: vi.fn(() => ({ width: 1080, height: 1080 })),
  exportDesign: vi.fn(),
  waitForFonts: vi.fn(async () => {}),
  isRaster: () => false,
  safeZoneChoices: () => [],
  safeZoneShape: () => null,
  hasOpenPath: vi.fn(() => false),
  keepOpenPath: vi.fn(),
  keepOpenText: vi.fn(),
  endEdits: vi.fn(),
  openFigBytes,
  readAsFig: async (_: unknown, file: File) => new Uint8Array(await file.arrayBuffer()),
  blankPageNotice: () => null,
  measureDocumentMemory: () => ({ level: 'ok', ratio: 0, totalBytes: 0, nodeCount: 0, imageCount: 0, largestImages: [] }),
  UnreadableFileError: class extends Error {},
  serializeDocument,
  loadTemplateIntoGraph: load,
  useEditorKeyboard: vi.fn(),
  shortcutGroups: () => [],
  useDocumentShortcuts: vi.fn(),
  auditDesign: (...args: Parameters<typeof engine.auditDesign>) => engine.auditDesign(...args),
  CanvasRoot: 'canvas-root',
  CanvasSurface: 'canvas-surface',
}))

function isDownloadDialog(node: { tag?: string; [key: string]: unknown }) {
  return node.tag === 'dialog' && node['aria-labelledby'] === 'download-title'
}

function mount(search: string) {
  let url = '/editor/' + search
  const history = { replaceState: (_: unknown, __: string, next: string) => { url = next } }
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { search, pathname: '/editor/' }, history }))
  const mounted = mountComponent(EditorApp)
  return { ...mounted, url: () => url, error: () => textContent(findAll(mounted.root, node => node['aria-live'] === 'polite')[0]) }
}

function resetFixture() {
  vi.clearAllMocks()
  phoneState.phone = null
  phoneState.save.mockReset()
  phoneState.share.mockReset()
  state.listeners.clear()
  state.canUndo = false
  state.canRedo = false
  state.undoLabel = null
  state.redoLabel = null
  editor.state.activeTool = 'SELECT'
  editor.state.editingTextId = null
  editor.state.selectedIds = new Set()
  selectedNode.value = null
  selectedCount.value = 0
}

test.each([
  { id: 'flyer/bake-sale-flyer', renders: 1 },
  { id: 'flyer/missing', renders: 0, error: 'Template not found' },
  { id: 'flyer/bake-sale', renders: 1, error: 'Couldn’t open' },
])('opening $id waits for the canvas and fits only a successful render', async ({ id, renders, error }) => {
  resetFixture()
  const { app, ready, root, error: message } = mount('?template=' + id)
  onTestFinished(() => {
    app.unmount()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  if (renders && error) {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    load.mockRejectedValueOnce(new Error('Bad JSX'))
  }
  expect(load).not.toHaveBeenCalled()
  ready()
  await vi.waitFor(() => {
    if (error) expect(message()).toContain(error)
    else expect(editor.zoomToFit).toHaveBeenCalledTimes(1)
  }, { timeout: 10_000 }) // vi.waitFor gives up after 1 s whatever testTimeout says (audio's trap, music d9fa7fb)
  expect(load).toHaveBeenCalledTimes(renders)
  if (error) {
    expect(editor.zoomToFit).not.toHaveBeenCalled()
    expect(message()).toContain('open a file')
    expect(findAll(root, node => node.tag === 'a' && textContent(node) === 'Choose a template')[0]).toMatchObject({ href: '/' })
  }
})

test.each(['?template=flyer/bake-sale-flyer', '?doc=draft'])('file controls wait for %s to finish loading', async search => {
  resetFixture()
  const { idb } = createStubIndexedDB()
  await createBrowserStore(idb).save({ id: 'draft', name: 'Draft', job: null, bytes: new Uint8Array([1]), expectedRevision: 0 })
  vi.stubGlobal('indexedDB', idb)
  const pending = Promise.withResolvers<boolean>()
  const start = search.startsWith('?doc') ? openFigBytes : load
  start.mockReturnValueOnce(pending.promise)
  const { app, ready, root } = mount(search)
  onTestFinished(() => {
    pending.resolve(true)
    app.unmount()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  const disabled = () => {
    const group = findAll(root, node => node['aria-label'] === 'File')[0]!
    return findAll(group, node => node.tag === 'button' || node.tag === 'input').map(node => node.disabled)
  }
  click(findAll(root, node => node.tag === 'button' && node.title === 'Text')[0]!)
  await nextTick()
  const addText = findAll(root, node => node.tag === 'button' && textContent(node).trim() === 'Add text')[0]!
  const check = findAll(root, node => node['aria-label'] === 'Accessibility check')[0]!
  const initial = disabled()
  ready()
  await vi.waitFor(() => expect(start).toHaveBeenCalledOnce(), { timeout: 10_000 })
  expect(disabled()).toEqual([true, true, true, true])
  expect(initial).toEqual([true, true, true, true])
  expect(addText.disabled).toBe(true)
  expect(check.disabled).toBe(true)
  expect(editor.setReadOnly.mock.lastCall).toEqual([true])
  pending.resolve(true)
  await vi.waitFor(() => expect(disabled()).toEqual([false, false, false, false]), { timeout: 10_000 })
  expect(addText.disabled).toBe(false)
  expect(check.disabled).toBe(false)
  expect(editor.setReadOnly.mock.lastCall).toEqual([false])
})

test.each(['createShape', 'zoomToFit'] as const)('a new design whose first frame fails in %s takes no edits, says so and leaves Open working', async step => {
  resetFixture()
  const { app, ready, root, error } = mount('?job=flyer')
  onTestFinished(() => { app.unmount(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  editor[step].mockImplementationOnce(() => { throw new Error('No frame') })
  ready()
  await nextTick()
  expect(error()).toContain('No frame')
  expect(editor.setReadOnly.mock.lastCall).toEqual([true])
  expect(findAll(root, node => node.tag === 'button' && textContent(node) === 'Open')[0]).toMatchObject({ disabled: false })
})

// A browser takes the graphics away: a phone short of memory, or a computer whose graphics driver starts again.
type Tree = ReturnType<typeof mountComponent>['root']
const canvasOf = (root: Tree) => findAll(root, node => node.tag === 'canvas-root')[0]!
const titleOf = (root: Tree) => findAll(root, node => node['aria-label'] === 'Design title')[0]!
async function loseCanvas(root: Tree) {
  ;(findAll(root, node => node.class === 'canvas-stage')[0]!.onWebglcontextlostCapture as () => void)()
  await nextTick()
}

test.each([
  ['?template=flyer/bake-sale-flyer', load], ['?doc=draft', openFigBytes], ['?job=flyer', editor.createShape],
] as const)('a lost canvas gives way to a new one, which opens %s no second time', async (search, opens) => {
  resetFixture()
  const { idb } = createStubIndexedDB()
  await createBrowserStore(idb).save({ id: 'draft', name: 'Draft', job: null, bytes: new Uint8Array([1]), expectedRevision: 0 })
  vi.stubGlobal('indexedDB', idb)
  const { app, ready, root, url } = mount(search)
  onTestFinished(() => { app.unmount(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  ready()
  await vi.waitFor(() => expect(titleOf(root).disabled).toBe(false), { timeout: 10_000 })
  const before = [titleOf(root).value, url(), editor.zoomToFit.mock.calls.length]
  const first = canvasOf(root)
  expect(opens).toHaveBeenCalledOnce()
  await loseCanvas(root)
  expect(canvasOf(root)).toBeDefined()
  expect(canvasOf(root)).not.toBe(first)
  ready()
  await nextTick()
  expect(opens).toHaveBeenCalledOnce()
  expect([titleOf(root).value, url(), editor.zoomToFit.mock.calls.length]).toEqual(before)
  expect(titleOf(root).disabled).toBe(false)
})

test('a canvas lost before its design is open leaves the opening to the next that draws, by Try again when one can’t start', async () => {
  resetFixture()
  const { app, ready, root, error } = mount('?template=flyer/bake-sale-flyer')
  onTestFinished(() => { app.unmount(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await loseCanvas(root)
  ;(canvasOf(root).onFailed as (error: Error) => void)(new Error('No graphics'))
  await nextTick()
  expect(error()).not.toContain('couldn’t start')
  expect(load).not.toHaveBeenCalled()
  click(findAll(root, node => node.tag === 'button' && textContent(node) === 'Try again')[0]!)
  await nextTick()
  ready()
  await vi.waitFor(() => expect(titleOf(root).disabled).toBe(false), { timeout: 10_000 })
  expect(load).toHaveBeenCalledOnce()
})

test('a canvas lost out of sight is replaced once, when the page is seen again', async () => {
  resetFixture()
  const page = Object.assign(new EventTarget(), { visibilityState: 'hidden', querySelector: () => null, querySelectorAll: () => [] })
  vi.stubGlobal('document', page)
  const { app, ready, root } = mount('?job=flyer')
  onTestFinished(() => { app.unmount(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  ready()
  await nextTick()
  const first = canvasOf(root)
  await loseCanvas(root)
  await loseCanvas(root)
  expect(canvasOf(root)).toBe(first)
  page.visibilityState = 'visible'
  page.dispatchEvent(new Event('visibilitychange'))
  await nextTick()
  const second = canvasOf(root)
  expect(second).not.toBe(first)
  page.dispatchEvent(new Event('visibilitychange'))
  await nextTick()
  expect(canvasOf(root)).toBe(second)
})

test('the fourth canvas lost within half a minute, or one that can’t start, says so with the design still open, and Try again brings one', async () => {
  resetFixture()
  const now = vi.spyOn(Date, 'now')
  const { app, ready, root, error } = mount('?job=flyer')
  onTestFinished(() => { app.unmount(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const alert = () => findAll(root, node => node.role === 'alert').map(textContent).join()
  const tryAgain = () => findAll(root, node => node.tag === 'button' && textContent(node) === 'Try again')[0]!
  ready()
  await nextTick()
  now.mockReturnValue(1_000_000)
  await loseCanvas(root)
  now.mockReturnValue(1_040_000)
  for (let time = 0; time < 3; time++) await loseCanvas(root)
  expect(alert()).toBe('')
  const last = canvasOf(root)
  await loseCanvas(root)
  expect(canvasOf(root)).toBe(last)
  expect(alert()).toContain('The canvas can’t draw right now. Your design is safe.')
  expect(titleOf(root).disabled).toBe(false)
  click(tryAgain())
  await nextTick()
  expect(alert()).toBe('')
  expect(canvasOf(root)).not.toBe(last)
  const failure = new Error('No graphics')
  ;(canvasOf(root).onFailed as (error: Error) => void)(failure)
  await nextTick()
  expect(log).toHaveBeenCalledExactlyOnceWith('design.canvas.lost', failure)
  expect(alert()).toContain('Your design is safe.')
  expect(error()).not.toContain('couldn’t start')
  expect(titleOf(root).disabled).toBe(false)
  click(tryAgain())
  await nextTick()
  expect(alert()).toBe('')
})

test('what is typed on a lost canvas stays in the design, as a step of its own, also while the next one waits for the person', async () => {
  const { root, editor, page, button } = await mountWithText()
  const layer = editor.graph.createNode('TEXT', page.id, { text: 'Bake Sale' })
  const type = (words: string) => {
    editor.select([layer.id])
    editor.startTextEditing(layer.id)
    editor.textEditor!.selectAll()
    editor.textEditor!.insert(words, layer)
    editor.updateTextEditNode(layer.id, { text: editor.textEditor!.state!.text })
  }
  const kept = (words: string, before: string) => {
    expect(editor.state.editingTextId).toBeNull()
    expect(layer.text).toBe(words)
    expect([...editor.state.selectedIds]).toEqual([layer.id])
    expect(editor.undo.peekUndo()?.label).toBe('Edit text')
    editor.undoAction()
    expect(editor.graph.getNode(layer.id)?.text).toBe(before)
    editor.redoAction()
  }
  type('Sunday market')
  await loseCanvas(root)
  kept('Sunday market', 'Bake Sale')
  for (let time = 0; time < 3; time++) await loseCanvas(root)
  type('Sunday cakes')
  click(button('Try again'))
  await nextTick()
  kept('Sunday cakes', 'Sunday market')
})

test('a paste into text on the canvas is the browser’s own, so no answer comes once that text is left', async () => {
  await mountWithText()
  const press = (typing: boolean, keys: object) => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'v', code: 'KeyV', ...keys })
    Object.defineProperty(event, 'target', { value: { matches: (selector: string) => typing && selector === '[data-canvas-text-input]' } })
    const kept = vi.spyOn(event, 'stopPropagation')
    window.dispatchEvent(event)
    return [kept.mock.calls.length > 0, event.defaultPrevented]
  }
  // Kept from the engine, which would ask for the clipboard, and left to the browser.
  for (const keys of [{ metaKey: true }, { ctrlKey: true }]) expect(press(true, keys)).toEqual([true, false])
  expect(press(true, {})).toEqual([false, false])
  expect(press(true, { metaKey: true, code: 'KeyC' })).toEqual([false, false])
  expect(press(false, { metaKey: true })).toEqual([false, false])
})

test('opening a file after a template failed puts its alert away', async () => {
  resetFixture()
  vi.stubGlobal('indexedDB', createStubIndexedDB().idb)
  const { app, ready, root, error } = mount('?template=flyer/missing')
  onTestFinished(() => { app.unmount(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  ready()
  await nextTick()
  expect(error()).toContain('Template not found')
  const input = findAll(root, node => node.tag === 'input' && node.type === 'file')[0]!
  const file = new File(['1'], 'Mine.fig')
  ;(input.onChange as (event: unknown) => void)({ target: { files: [file], value: 'Mine.fig' } })
  const title = findAll(root, node => node['aria-label'] === 'Design title')[0]!
  await vi.waitFor(() => expect(title).toMatchObject({ value: 'Mine', disabled: false }), { timeout: 10_000 })
  expect(findAll(root, node => node.class === 'shell-alert')).toHaveLength(0)
  expect(error()).toBe('Saved')
})

test('the logo saves an edit before it leaves, stays when that fails, and is only a link otherwise', async () => {
  resetFixture()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const stub = createStubIndexedDB()
  vi.stubGlobal('indexedDB', stub.idb)
  const { app, ready, root, error } = mount('')
  const assign = vi.fn()
  Object.assign(window.location, { assign })
  onTestFinished(() => { app.unmount(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  ready()
  await nextTick()
  const press = (keys: object = {}) => {
    const event = Object.assign(new Event('click', { cancelable: true }), { metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...keys })
    ;(findAll(root, node => node.class === 'brand')[0]!.onClick as (event: Event) => void)(event)
    return event.defaultPrevented
  }
  const rename = (value: string) => (findAll(root, node => node['aria-label'] === 'Design title')[0]!.onInput as (event: object) => void)({ target: { value } })
  expect(press()).toBe(false) // nothing to save

  rename('Fair')
  expect(press({ metaKey: true })).toBe(false) // another tab: this one stays open
  const stays = () => textContent(root).includes('Press the logo again to leave without it.')
  stub.failNextWrite = new Error('Full')
  expect(press()).toBe(true)
  await vi.waitFor(() => expect(stays()).toBe(true), { timeout: 10_000 })
  expect(error()).toContain('Changes haven’t been saved')
  expect(assign).not.toHaveBeenCalled()
  expect(press()).toBe(false) // told once: now a computer's browser asks, and an iPhone leaves

  // Saved after all, that word is gone, and the logo saves again. An edit made during its save goes along.
  const saved = async () => (await createBrowserStore(stub.idb).list()).map(({ name }) => name)
  rename('Fair 2')
  window.dispatchEvent(new Event('pagehide'))
  await vi.waitFor(() => expect(stays()).toBe(false), { timeout: 10_000 })
  rename('Fair 3')
  expect(press()).toBe(true)
  rename('Fair 4')
  await vi.waitFor(() => expect(assign).toHaveBeenCalledExactlyOnceWith('/'), { timeout: 10_000 })
  expect(await saved()).toEqual(['Fair 4'])

  // Autosave failed before the logo was ever pressed: the press tries once more.
  assign.mockClear()
  rename('Fair 5')
  stub.failNextWrite = new Error('Full')
  window.dispatchEvent(new Event('pagehide'))
  await vi.waitFor(() => expect(stub.failNextWrite).toBeFalsy(), { timeout: 10_000 })
  await vi.waitFor(() => expect(error()).toContain('Changes haven’t been saved'), { timeout: 10_000 })
  expect(press()).toBe(true)
  await vi.waitFor(() => expect(assign).toHaveBeenCalledExactlyOnceWith('/'), { timeout: 10_000 })
  expect(await saved()).toEqual(['Fair 5'])

  // A path that can't be finished is in no save.
  assign.mockClear()
  vi.mocked(hasOpenPath).mockReturnValue(true)
  onTestFinished(() => { vi.mocked(hasOpenPath).mockReset() })
  rename('Fair 6')
  expect(press()).toBe(true)
  await vi.waitFor(() => expect(stays()).toBe(true), { timeout: 10_000 })
  expect(assign).not.toHaveBeenCalled()
})

test('the logo leaves once the picture for Recent is stored too, and waits a second for it at most', async () => {
  resetFixture()
  const stub = createStubIndexedDB()
  vi.stubGlobal('indexedDB', stub.idb)
  const { app, ready, root, error } = mount('')
  const assign = vi.fn()
  Object.assign(window.location, { assign })
  picture.png = new Uint8Array([1])
  Object.assign(editor, { isInteractiveEditing: () => false })
  onTestFinished(() => {
    picture.png = null; picture.stored = Promise.resolve(); Reflect.deleteProperty(editor, 'isInteractiveEditing')
    app.unmount(); vi.unstubAllGlobals()
  })
  ready()
  await nextTick()
  const rename = (value: string) => (findAll(root, node => node['aria-label'] === 'Design title')[0]!.onInput as (event: object) => void)({ target: { value } })
  const press = () => {
    const event = Object.assign(new Event('click', { cancelable: true }), { metaKey: false })
    ;(findAll(root, node => node.class === 'brand')[0]!.onClick as (event: Event) => void)(event)
    return event.defaultPrevented
  }
  const leave = (name: string) => {
    rename(name)
    press()
  }
  let stored!: () => void
  picture.stored = new Promise(done => { stored = done })
  leave('Fair')
  await vi.waitFor(() => expect(error()).toBe('Saved'), { timeout: 10_000 })
  await new Promise(done => setTimeout(done, 100))
  expect(assign).not.toHaveBeenCalled()
  // An edit made during that wait goes along too.
  rename('Fair, May')
  stored()
  await vi.waitFor(() => expect(assign).toHaveBeenCalledExactlyOnceWith('/'), { timeout: 10_000 })
  const [design] = await createBrowserStore(stub.idb).list()
  expect(design!.name).toBe('Fair, May')
  expect(await createBrowserStore(stub.idb).readPreview(design!.id, design!.revision)).toEqual(picture.png)
  // With nothing left to store, the link goes by itself.
  expect(press()).toBe(false)

  // Saved by itself a moment ago: neither the first press nor a second one cuts its picture off, and nothing is saved anew.
  assign.mockClear()
  picture.stored = new Promise(done => { stored = done })
  rename('Fair, June')
  await vi.waitFor(async () => expect((await createBrowserStore(stub.idb).list())[0]!.name).toBe('Fair, June'), { timeout: 10_000 })
  await vi.waitFor(() => expect(error()).toBe('Saved'), { timeout: 10_000 })
  expect([press(), press()]).toEqual([true, true])
  await new Promise(done => setTimeout(done, 100))
  expect(assign).not.toHaveBeenCalled()
  stored()
  await vi.waitFor(() => expect(assign).toHaveBeenCalledExactlyOnceWith('/'), { timeout: 10_000 })
  const [autosaved] = await createBrowserStore(stub.idb).list()
  expect(autosaved!.revision).toBe(design!.revision + 1)
  expect(await createBrowserStore(stub.idb).readPreview(autosaved!.id, autosaved!.revision)).toEqual(picture.png)

  // One that never comes to its end holds nobody back for long.
  assign.mockClear()
  picture.stored = new Promise(() => {})
  leave('Fair 2')
  await vi.waitFor(() => expect(assign).toHaveBeenCalledExactlyOnceWith('/'), { timeout: 10_000 })
  expect((await createBrowserStore(stub.idb).list()).map(({ name }) => name)).toEqual(['Fair 2'])
})

test.each([
  { waiting: 'Poster.fig', opens: true, error: '' },
  { waiting: 'a file that isn’t a design', opens: false, error: 'Design can’t open this file' },
  { waiting: 'nothing', opens: null, error: 'no longer waiting' },
])('?import=<key> with $waiting uses the key once and leaves Open working', async ({ opens, error }) => {
  resetFixture()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const { idb } = createStubIndexedDB()
  vi.stubGlobal('indexedDB', idb)
  const files = createPendingFileStore(idb)
  if (opens !== null) await files.put('key', new File(['fig'], 'Poster.fig'))
  if (opens) openFigBytes.mockResolvedValueOnce(true)
  else openFigBytes.mockRejectedValueOnce(new UnreadableFileError())
  const { app, ready, root, error: message, url } = mount('?import=key')
  onTestFinished(() => { app.unmount(); openFigBytes.mockReset(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  ready()
  await vi.waitFor(() => expect(url()).toMatch(opens ? /^\/editor\/\?doc=./ : /^\/editor\/$/), { timeout: 10_000 })
  await nextTick()
  expect(message()).toContain(error)
  expect(await files.take('key')).toBeNull()
  const control = (label: string) => findAll(root, node => node['aria-label'] === label || (node.tag === 'button' && textContent(node) === label)).at(-1)!
  expect(control('Design title')).toMatchObject({ value: opens ? 'Poster' : 'Untitled', disabled: !opens })
  expect(control('Open').disabled).toBe(false)
  expect(editor.setReadOnly.mock.lastCall).toEqual([!opens])
})

test('a file handed over while storage can’t be read says so, and Retry opens it', async () => {
  resetFixture()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const stub = createStubIndexedDB()
  vi.stubGlobal('indexedDB', stub.idb)
  await createPendingFileStore(stub.idb).put('key', new File(['fig'], 'Poster.fig'))
  const { app, ready, root, error, url } = mount('?import=key')
  onTestFinished(() => { app.unmount(); openFigBytes.mockReset(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  stub.failNextOpen = new Error('Storage is off')
  ready()
  await vi.waitFor(() => expect(error()).toContain('storage couldn’t be read'), { timeout: 10_000 })
  // A reload asks for it again.
  expect(url()).toBe('/editor/?import=key')
  const button = (label: string) => findAll(root, node => node.tag === 'button' && textContent(node) === label)[0]!
  expect(button('Open').disabled).toBe(false)
  openFigBytes.mockResolvedValueOnce(true)
  click(button('Retry'))
  await vi.waitFor(() => expect(url()).toMatch(/^\/editor\/\?doc=./), { timeout: 10_000 })
  await nextTick()
  expect(error()).toBe('Saved')
  expect(findAll(root, node => node['aria-label'] === 'Design title')[0]).toMatchObject({ value: 'Poster', disabled: false })
})

test('a file that storage never hands over stops loading after half a minute, with Open ready', async () => {
  resetFixture()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('indexedDB', { open: () => ({}) })
  const { app, ready, root, error, url } = mount('?import=key')
  onTestFinished(() => { app.unmount(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  ready()
  await vi.advanceTimersByTimeAsync(29_000)
  expect(error()).toBe('')
  await vi.advanceTimersByTimeAsync(1_000)
  expect(error()).toContain('storage couldn’t be read')
  expect(url()).toBe('/editor/?import=key')
  expect(findAll(root, node => node.tag === 'button' && textContent(node) === 'Open')[0]!.disabled).toBe(false)
})

// A repeated error needs a new DOM mutation inside the existing live region.
function liveMessage(root: Parameters<typeof findAll>[0], message: string) {
  const region = findAll(root, node => node['aria-live'] === 'polite')[0]!
  const span = findAll(region, node => node.tag === 'span' && textContent(node) === message)[0]
  expect(span).toBeDefined()
  return span
}

test('Undo and Redo track history changes, show step hints, handle errors and release listeners on unmount', async () => {
  resetFixture()
  const { app, root } = mount('')
  onTestFinished(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const undoButton = () => findAll(root, (node) => node.tag === 'button' && String(node['aria-label'] ?? '').startsWith('Undo'))[0]!
  const redoButton = () => findAll(root, (node) => node.tag === 'button' && String(node['aria-label'] ?? '').startsWith('Redo'))[0]!

  expect(undoButton().disabled).toBe(true)
  expect(undoButton().title).toBe('Nothing to undo')
  expect(redoButton().disabled).toBe(true)
  expect(redoButton().title).toBe('Nothing to redo')

  state.canUndo = true
  state.undoLabel = 'Edit text'
  for (const listener of state.listeners.get('history:changed') ?? []) listener()
  await nextTick()

  expect(undoButton().disabled).toBe(false)
  expect(undoButton().title).toBe('Undo Edit text')
  expect(undoButton()['aria-label']).toBe('Undo Edit text')

  ;(undoButton().onClick as () => void)()
  expect(engineUndo).toHaveBeenCalledTimes(1)

  // Failed undo logs a named event and offers inline Retry.
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  engineUndo.mockImplementationOnce(() => { throw new Error('boom') })
  ;(undoButton().onClick as () => void)()
  await nextTick()

  expect(errorSpy).toHaveBeenCalledWith('design.history.undo_failed', expect.any(Error))
  const alert = findAll(root, (node) => node.class === 'inline-error')[0]!
  expect(textContent(alert)).toContain('Couldn’t undo that step.')
  const retry = findAll(alert, (node) => node.tag === 'button' && textContent(node) === 'Retry')[0]!
  const first = liveMessage(root, 'Couldn’t undo that step.')
  engineUndo.mockImplementationOnce(() => { throw new Error('boom') })
  click(retry)
  await nextTick()
  expect(liveMessage(root, 'Couldn’t undo that step.') === first).toBe(false)
  click(retry)
  expect(engineUndo).toHaveBeenCalledTimes(4)

  app.unmount()
  expect(state.listeners.get('history:changed')?.size ?? 0).toBe(0)
  expect(editor.dispose).toHaveBeenCalledTimes(1)
})

test('opening Download ends a path in progress first, so its size and selection count it', async () => {
  resetFixture()
  const { app, root, ready } = mount('')
  onTestFinished(() => { app.unmount(); vi.unstubAllGlobals() })
  ready()
  expect(keepOpenPath).not.toHaveBeenCalled()
  click(findAll(root, node => node.tag === 'button' && textContent(node) === 'Download')[0]!)
  await nextTick()
  expect(findAll(root, isDownloadDialog)).toHaveLength(1)
  expect(keepOpenPath).toHaveBeenCalledExactlyOnceWith(editor)
})

test('the Download dialog says what stays out once the fonts are in that the design is measured with, and as they change it', async () => {
  resetFixture()
  const { app, root, ready } = mount('')
  const fonts = Promise.withResolvers<void>()
  vi.mocked(waitForFonts).mockReturnValueOnce(fonts.promise)
  vi.mocked(downloadDimensions).mockReturnValue({ width: 1080, height: 1080, leavesOut: true })
  onTestFinished(() => { app.unmount(); vi.mocked(downloadDimensions).mockReturnValue({ width: 1080, height: 1080 }); vi.unstubAllGlobals() })
  ready()
  click(findAll(root, node => node.tag === 'button' && textContent(node) === 'Download')[0]!)
  await nextTick()
  const dialog = () => textContent(findAll(root, isDownloadDialog)[0])
  expect(dialog()).not.toContain('left out')
  fonts.resolve()
  await vi.waitFor(() => expect(dialog()).toContain('left out'), { timeout: 10_000 })
  vi.mocked(downloadDimensions).mockReturnValue({ width: 1200, height: 1080 })
  editor.state.sceneVersion++
  await nextTick()
  expect(dialog()).not.toContain('left out')
})

test('while a path can’t be finished the Download dialog says so and offers nothing, since its size and selection would be wrong', async () => {
  resetFixture()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const { app, root, ready, error } = mount('')
  onTestFinished(() => { app.unmount(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  ready()
  vi.mocked(keepOpenPath).mockImplementationOnce(() => { throw new Error('Path') })
  click(findAll(root, node => node.tag === 'button' && textContent(node) === 'Download')[0]!)
  await nextTick()
  expect(error()).toContain('path in progress')
  expect(findAll(root, node => node.tag === 'fieldset' || node.class === 'download').map(node => node.disabled)).toEqual([true, true])
})

test('Download waits for a design, and its dialog goes, with a file still being made, once another design starts to open', async () => {
  resetFixture()
  vi.stubGlobal('indexedDB', createStubIndexedDB().idb)
  const { app, root, ready } = mount('')
  const createElement = vi.fn()
  vi.stubGlobal('document', { createElement })
  onTestFinished(() => { app.unmount(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  const button = findAll(root, node => node.tag === 'button' && textContent(node) === 'Download')[0]!
  const dialogs = () => findAll(root, isDownloadDialog)
  const pressShortcut = async () => {
    vi.mocked(useEditorKeyboard).mock.lastCall![0]!.shortcuts!.find(({ id }) => id === 'download')!.run({} as KeyboardEvent)
    await nextTick()
  }
  await pressShortcut()
  expect(dialogs()).toHaveLength(0)
  expect(button.disabled).toBe(true)
  ready()
  await pressShortcut()
  expect(dialogs()).toHaveLength(1)
  expect(button.disabled).toBe(false)

  const [file, opened] = [Promise.withResolvers<Awaited<ReturnType<typeof exportDesign>>>(), Promise.withResolvers<boolean>()]
  vi.mocked(exportDesign).mockReturnValueOnce(file.promise)
  openFigBytes.mockReturnValueOnce(opened.promise)
  ;(findAll(root, node => node.tag === 'form')[0]!.onSubmit as (event: Partial<Event>) => void)({ preventDefault() {} })
  ;(findAll(root, node => node.type === 'file')[0]!.onChange as (event: unknown) => void)({
    target: { files: [new File(['1'], 'Next.fig')] },
  })
  await pressShortcut()
  expect(dialogs()).toHaveLength(0)
  expect(button.disabled).toBe(true)
  file.resolve({ data: '<svg/>', mimeType: 'image/svg+xml', extension: 'svg', warnings: [] })
  opened.resolve(true)
  await vi.waitFor(() => expect(button.disabled).toBe(false), { timeout: 10_000 })
  expect(exportDesign).toHaveBeenCalledOnce()
  expect(dialogs()).toHaveLength(0)
  expect(createElement).not.toHaveBeenCalled()
})

test('Easy Text panel opens on press, activates the engine Text tool and keeps Download as the sole main fill', async () => {
  resetFixture()
  const { app, root, ready } = mount('')
  onTestFinished(() => {
    app.unmount()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  expect(findAll(root, (node) => node.class === 'button-main')).toHaveLength(1)
  expect(findAll(root, (node) => node.id === 'easy-text-panel')).toHaveLength(0)

  const textRail = findAll(root, (node) => node.tag === 'button' && node.title === 'Text')[0]!
  ;(textRail.onClick as () => void)()
  await nextTick()

  expect(findAll(root, (node) => node.id === 'easy-text-panel')).toHaveLength(1)
  const addText = findAll(root, (node) => node.tag === 'button' && textContent(node).trim() === 'Add text')[0]!
  expect(addText.disabled).toBe(true)
  ready()
  await nextTick()
  expect(addText.disabled).toBe(false)
  click(addText, 1)
  await nextTick()

  expect(editor.state.activeTool).toBe('TEXT')
  expect(findAll(root, (node) => node.class === 'button-main')).toHaveLength(1)

  const close = findAll(root, (node) => node.tag === 'button' && node['aria-label'] === 'Close Text panel')[0]!
  ;(close.onClick as () => void)()
  await nextTick()
  expect(findAll(root, (node) => node.id === 'easy-text-panel')).toHaveLength(0)
})

test('opening ?doc=<id> restores the saved title and reports a missing document with Retry', async () => {
  resetFixture()
  const { idb } = createStubIndexedDB()
  const store = createBrowserStore(idb)
  await store.save({ id: 'saved-1', name: 'Spring Poster', job: 'poster', bytes: new Uint8Array([4, 5]), expectedRevision: 0 })
  vi.stubGlobal('indexedDB', idb)

  const restored = mount('?doc=saved-1')
  onTestFinished(() => {
    restored.app.unmount()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  restored.ready()
  await vi.waitFor(() => expect(openFigBytes).toHaveBeenCalledTimes(1), { timeout: 10_000 })
  const titleInput = findAll(restored.root, (node) => node.tag === 'input' && node['aria-label'] === 'Design title')[0]!
  expect(titleInput.value).toBe('Spring Poster')

  const missing = mount('?doc=missing-doc')
  onTestFinished(() => missing.app.unmount())
  missing.ready()
  await vi.waitFor(() => expect(missing.error()).toMatch(/wasn’t found/i), { timeout: 10_000 })
  expect(findAll(missing.root, (node) => node.class === 'shell-alert' && textContent(node).includes('Retry'))).toHaveLength(1)
})

// Loaded with the file, outside any test's time limit: on a busy Mac the engine alone takes most of a minute.
const engine = await vi.importActual<typeof import('../engine/index.ts')>('../engine/index.ts')

async function mountWithText(search = '', design = engine.createDesignEditor()) {
  resetFixture()
  const { editor, page } = design
  // Initialise the engine's text editor without a drawing surface in Node.
  const [kit, renderer] = [{}, {}] as Parameters<typeof editor.setCanvasKit>
  editor.setCanvasKit(kit, renderer)
  editor.removeCanvasRenderer(renderer)
  vi.mocked(createDesignEditor).mockReturnValueOnce(design)
  vi.mocked(useEditor).mockReturnValue(editor)
  const { app, root, ready, error } = mount(search)
  onTestFinished(() => { app.unmount(); vi.mocked(useEditor).mockReset(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  ready()
  const button = (label: string) => findAll(root, node => node.tag === 'button' &&
    (textContent(node).trim() === label || String(node['aria-label']).startsWith(label)))[0]!
  const { ignore, shortcuts } = vi.mocked(useEditorKeyboard).mock.lastCall![0]!
  const key = (id: string) => shortcuts!.find(shortcut => shortcut.id === id)!.run({} as KeyboardEvent)
  return { editor, page, root, button, ignore: ignore!, key, error }
}

test('Feedback opens on the selected design and keeps the canvas from taking dialog keys and cuts', async () => {
  const { editor, page, button } = await mountWithText()
  const shape = editor.graph.createNode('RECTANGLE', page.id)
  editor.select([shape.id])
  await nextTick()
  const version = editor.state.sceneVersion
  const selection = new Set(editor.state.selectedIds)
  const active = vi.mocked(useEditorKeyboard).mock.lastCall![0]!.active as () => boolean
  const canCut = () => !window.dispatchEvent(new Event('beforecut', { cancelable: true }))
  let popup: EventTarget | null = null
  vi.stubGlobal('document', { querySelector: (selector: string) => selector === '.feedback-popup[open]' ? popup : null })
  openFeedback.mockImplementationOnce(() => { popup = new EventTarget() })
  expect(active()).toBe(true)
  expect(canCut()).toBe(true)
  expect(button('Feedback')).toBeDefined()
  await click(button('Feedback'))
  expect(openFeedback).toHaveBeenCalledExactlyOnceWith(Feedback)
  expect(editor.state.sceneVersion).toBe(version)
  expect(editor.state.selectedIds).toEqual(selection)
  expect(active()).toBe(false)
  expect(canCut()).toBe(false)
  popup = null
  expect(active()).toBe(true)
  expect(canCut()).toBe(true)
})

function appearanceControls(root: ReturnType<typeof mountComponent>['root']) {
  const header = findAll(root, node => node.tag === 'header')[0]!
  const openers = findAll(header, node => node.tag === 'button' && node['aria-label'] === 'Appearance')
  expect(openers).toHaveLength(1)
  const opener = openers[0]!
  const section = findAll(root, node => node.tag === 'section' && node.id === opener['aria-controls'])[0]!
  const close = findAll(section, node => node.tag === 'button' && textContent(node) === 'Close')[0]!
  opener.focus = vi.fn()
  close.focus = vi.fn(() => (section.onFocusin as () => void)())
  const choice = (name: string, value?: string) =>
    findAll(section, node => node.tag === 'input' && node.name === name && node.value === value)[0]!
  return { header, opener, section, close, choice }
}

test.each([[1440, 900, 'wide'], [320, 640, 'phone']] as const)(
  'Appearance at %i × %i guards the canvas only during panel focus and keeps the text edit and chosen zoom',
  async (innerWidth, innerHeight, band) => {
    vi.stubGlobal('indexedDB', createStubIndexedDB().idb)
    const { storage, saved } = appearanceBrowser()
    const { root, editor, page, button } = await mountWithText()
    Object.assign(window, { innerWidth, innerHeight })
    window.dispatchEvent(new Event('resize'))
    const stage = findAll(root, node => node.class === 'canvas-stage')[0]!
    Object.assign(stage, { clientWidth: innerWidth, clientHeight: 400 })
    const layer = editor.graph.createNode('TEXT', page.id, { name: 'Headline', text: 'Bake Sale' })
    click(button('Text'))
    await nextTick()
    const field = findAll(root, node => node.tag === 'textarea' && node.value === layer.text)[0]!
    await focusField(field)('Sunday market')
    editor.select([layer.id])
    click(button('Zoom in'))
    await nextTick()
    const { zoom } = editor.state
    expect(zoom).toBeGreaterThan(1)
    const step = editor.undo.peekUndo()
    expect(step?.label).toBe('Edit text')
    const folds = storage.getItem(FOLDS_STORAGE_KEY)
    expect(folds).toBeTruthy()
    const active = vi.mocked(useEditorKeyboard).mock.lastCall![0]!.active as () => boolean
    const canvas = () => [active(), ...['beforecut', 'beforepaste'].map(type =>
      !window.dispatchEvent(new Event(type, { cancelable: true })))]
    expect(canvas()).toEqual([true, true, true])
    expect(findAll(root, node => node.class === 'editor-main')[0]!['data-band']).toBe(band)
    const { header, opener, section, close, choice } = appearanceControls(root)
    expect(opener).toMatchObject({ title: 'Appearance', 'aria-expanded': false })
    const file = findAll(header, node => node['aria-label'] === 'File')[0]!
    const line = file.parent as typeof header
    expect(line.class).toContain('toolbar-file')
    expect(line.children[line.children.indexOf(file) + 1]).toBe(opener)
    expect(root.children[root.children.indexOf(header) + 1]).toBe(section)
    expect(section.hidden).toBe(true)
    expect(findAll(section, node => node.tag === 'input')).toHaveLength(0)
    stage.clientHeight = 260
    await click(opener)
    await nextTick()
    expect(opener['aria-expanded']).toBe(true)
    expect(section.hidden).toBe(false)
    expect(textContent(findAll(section, node => node.tag === 'h2' && node.id === section['aria-labelledby'])[0])).toBe('Appearance')
    expect(close.focus).toHaveBeenCalledOnce()
    expect(findAll(section, node => node.tag === 'legend').map(textContent)).toEqual(['Theme', 'Interface size'])
    expect(findAll(section, node => node.tag === 'label').map(n => textContent(n).trim())).toEqual([
      'System', 'Light', 'Dark', 'Standard 100%', 'Large 115%', 'Largest 130%', 'More contrast',
    ])
    expect(choice('theme', 'system').checked).toBe(true)
    expect(choice('uiSize', 'standard').checked).toBe(true)
    expect(choice('contrast').checked).toBe(false)
    expect(canvas()).toEqual([false, false, false])
    const cut = Object.assign(new Event('cut', { cancelable: true }), { clipboardData: { setData: vi.fn() } })
    Object.defineProperty(cut, 'target', { value: close })
    window.dispatchEvent(cut)
    expect(cut.clipboardData.setData).not.toHaveBeenCalled()
    ;(section.onFocusout as () => void)()
    await nextTick()
    expect(canvas()).toEqual([true, true, true])
    ;(section.onFocusin as () => void)()
    await nextTick()
    expect(canvas()).toEqual([false, false, false])
    const dark = choice('theme', 'dark')
    ;(dark.change as () => void)()
    await nextTick()
    expect(saved().theme).toBe('dark')
    const escape = Object.assign(new Event('keydown'), { key: 'Escape' })
    for (const handler of [section.onKeydown].flat() as EventListener[]) handler(escape)
    await nextTick()
    expect(opener.focus).toHaveBeenCalledOnce()
    expect(opener['aria-expanded']).toBe(false)
    expect(section.hidden).toBe(true)
    expect(canvas()).toEqual([true, true, true])
    await click(opener)
    await nextTick()
    expect(close.focus).toHaveBeenCalledTimes(2)
    expect(choice('theme', 'dark')).toBe(dark)
    expect(dark.checked).toBe(true)
    stage.clientHeight = 400
    await click(close)
    await nextTick()
    expect(opener.focus).toHaveBeenCalledTimes(2)
    expect(section.hidden).toBe(true)
    expect(canvas()).toEqual([true, true, true])
    expect(storage.getItem(FOLDS_STORAGE_KEY)).toBe(folds)
    expect(findAll(root, node => node.tag === 'textarea')).toContain(field)
    expect(findAll(root, node => node.class === 'canvas-stage')[0]).toBe(stage)
    expect(editor.state.currentPageId).toBe(page.id)
    expect(editor.state.zoom).toBe(zoom)
    expect([...editor.state.selectedIds]).toEqual([layer.id])
    expect(editor.getSelectedNode()).toStrictEqual(layer)
    expect(editor.graph.getNode(layer.id)).toBe(layer)
    expect(layer.text).toBe('Sunday market')
    expect(editor.undo.peekUndo()).toBe(step)
    click(button('Undo Edit text'))
    expect(layer.text).toBe('Bake Sale')
    await nextTick()
    click(button('Redo Edit text'))
    expect(layer.text).toBe('Sunday market')
  })

async function phoneHeadline(innerWidth: number, innerHeight: number) {
  const browser = appearanceBrowser()
  const input = new EventTarget()
  Object.assign(document, { querySelector: (selector: string) => selector === '.feedback-popup[open]' ? null : input })
  const { editor, page, root, button } = await mountWithText()
  Object.assign(window, { innerWidth, innerHeight })
  window.dispatchEvent(new Event('resize'))
  const headline = editor.graph.createNode('TEXT', page.id, { name: 'Headline', text: 'Bake Sale', width: 200, height: 50 })
  return { editor, headline, input, browser, button, root, ...appearanceControls(root) }
}

test('two phone taps after choosing Dark give Tab its Done button back without refocusing Appearance', async () => {
  const { editor, headline, input, browser, button, root, opener, section, choice } = await phoneHeadline(320, 640)
  await click(opener)
  ;(choice('theme', 'dark').change as () => void)()
  await nextTick()
  expect(browser.root()['data-theme']).toBe('dark')
  expect(section.hidden).toBe(false)
  ;(section.onFocusout as () => void)()
  await nextTick()
  // Without a drawing surface, use the graph's own deep hit test.
  vi.spyOn(editor, 'hitTestAtPoint').mockImplementation((x, y) => editor.graph.hitTestDeep(x, y, editor.state.currentPageId))
  const stage = findAll(root, node => node.class === 'canvas-stage')[0]!
  function tap(identifier: number) {
    const changedTouches = [{ identifier, clientX: 50, clientY: 25 }]
    ;(stage.touchstart as EventListener)(Object.assign(new Event('touchstart'), { touches: changedTouches, changedTouches }))
    ;(stage.touchend as EventListener)(Object.assign(new Event('touchend'), { touches: [], changedTouches }))
  }
  tap(1)
  expect(editor.getSelectedNode()?.id).toBe(headline.id)
  expect(editor.state.editingTextId).toBeNull()
  tap(2)
  await nextTick()
  expect(editor.state.editingTextId).toBe(headline.id)
  editor.textEditor!.insert('Pie Day', headline)
  editor.updateTextEditNode(headline.id, { text: editor.textEditor!.state!.text })
  expect(section.hidden).toBe(true)
  expect(opener['aria-expanded']).toBe(false)
  expect(opener.focus).not.toHaveBeenCalled()
  const done = button('Done')
  done.focus = vi.fn()
  input.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Tab' }))
  expect(done.focus).toHaveBeenCalledOnce()
  click(done)
  expect(editor.state.editingTextId).toBeNull()
  expect(headline.text).toBe('Pie Day')
  expect(browser.root()['data-theme']).toBe('dark')
})

test('during a phone edit, leaving an Appearance control keeps the panel open until typing resumes', async () => {
  const { editor, headline, input, opener, section } = await phoneHeadline(844, 390)
  editor.startTextEditing(headline.id)
  await nextTick()
  await click(opener)
  await nextTick()
  expect(section.hidden).toBe(false)
  ;(section.onFocusout as () => void)()
  await nextTick()
  expect(section.hidden).toBe(false)
  input.dispatchEvent(new Event('focus'))
  await nextTick()
  expect(section.hidden).toBe(true)
  expect(opener.focus).not.toHaveBeenCalled()
  expect(editor.state.editingTextId).toBe(headline.id)
})

test.each([[1440, 900, 45], [320, 640, 16], [844, 390, 16]])(
  'Fit follows Appearance opening, changing size and closing at %i × %i', async (innerWidth, innerHeight, margin) => {
    const { storage } = appearanceBrowser()
    const { editor, root, page } = await mountWithText()
    const stage = findAll(root, node => node.class === 'canvas-stage')[0]!
    Object.assign(stage, { clientWidth: innerWidth, clientHeight: 380 })
    Object.assign(window, { innerWidth, innerHeight })
    window.dispatchEvent(new Event('resize'))
    await nextTick()
    const frame = editor.graph.createNode('FRAME', page.id, { width: 400, height: 900 })
    editor.zoomToFit()
    const checkFit = () => {
      const { panX, panY, zoom } = editor.state
      expect(panX + frame.width * zoom / 2).toBeCloseTo(innerWidth / 2)
      expect(panY).toBeCloseTo(Math.max(margin, 28)) // the design's name stands above it
      expect(panY + frame.height * zoom).toBeCloseTo(Number(stage.clientHeight) - margin)
    }
    checkFit()
    const { opener, choice, section } = appearanceControls(root)
    stage.clientHeight = 260
    await click(opener)
    await nextTick()
    checkFit()
    stage.clientHeight = 200
    const largest = choice('uiSize', 'largest')
    largest.scrollIntoView = vi.fn()
    Object.assign(document, { activeElement: largest })
    ;(largest.change as () => void)()
    await nextTick()
    checkFit()
    expect(largest.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })

    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(storage, 'setItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError') })
    stage.clientHeight = 180
    ;(choice('theme', 'dark').change as () => void)()
    await vi.waitFor(() => expect(textContent(section)).toContain('Allow storage'), { timeout: 10_000 })
    checkFit()
    stage.clientHeight = 320
    await click(opener)
    await nextTick()
    expect(opener.focus).toHaveBeenCalledOnce()
    checkFit()
  })

test('Appearance remains available after a failed load and a blocked write finishes while closed', async () => {
  const browser = appearanceBrowser()
  const { root, error } = await mountWithText('?template=flyer/missing')
  expect(error()).toContain('Template not found')
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(browser.storage, 'setItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError') })
  const { opener, section, close, choice } = appearanceControls(root)
  expect(opener.disabled).toBeFalsy()
  await click(opener)
  await nextTick()
  const dark = choice('theme', 'dark')
  await navigator.locks.request('hubnx-design:appearance', async () => {
    ;(dark.change as () => void)()
    await nextTick()
    expect(browser.root()['data-theme']).toBe('dark')
    await click(close)
    await nextTick()
    expect(section.hidden).toBe(true)
  })
  await vi.waitFor(() => expect(textContent(section)).toContain('Allow storage'), { timeout: 10_000 })
  expect(section.hidden).toBe(true)
  expect(close.focus).toHaveBeenCalledOnce()
  expect(opener.focus).toHaveBeenCalledOnce()
  await click(opener)
  await nextTick()
  expect(choice('theme', 'dark')).toBe(dark)
  expect(dark.checked).toBe(true)
  expect(textContent(section)).toContain('Allow storage')
})

test('Appearance shortcuts stop during canvas typing, other dialogs and closure', async () => {
  const { saved } = appearanceBrowser()
  Object.assign(document, { querySelector: () => null })
  const { root, editor, page, button } = await mountWithText()
  const { opener } = appearanceControls(root)
  const shortcut = () => !window.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), {
    key: '+', code: 'Equal', ctrlKey: true, altKey: true, shiftKey: true,
  }))
  await click(opener)
  await nextTick()
  expect(shortcut()).toBe(true)
  await nextTick()
  expect(saved().uiSize).toBe('large')
  const layer = editor.graph.createNode('TEXT', page.id, { text: 'Bake Sale' })
  editor.startTextEditing(layer.id)
  await nextTick()
  expect(editor.state.editingTextId).toBe(layer.id)
  expect(shortcut()).toBe(false)
  editor.commitTextEdit()
  await nextTick()
  await click(button('Accessibility check'))
  const dialog = findAll(root, node => node['aria-labelledby'] === 'audit-title')[0]!
  expect(dialog.open).toBe(true)
  expect(shortcut()).toBe(false)
  ;(dialog.onClose as () => void)()
  await nextTick()
  expect(shortcut()).toBe(true)
  await nextTick()
  expect(saved().uiSize).toBe('largest')
  await click(opener)
  await nextTick()
  expect(shortcut()).toBe(false)
})

async function openWithMissingFont() {
  vi.stubGlobal('indexedDB', createStubIndexedDB().idb)
  const view = await mountWithText()
  const { graph, page } = engine.createDesignEditor()
  vi.stubGlobal('fetch', async (url: string) => url === '/InterVariable.ttf'
    ? new Response(fontFile('node_modules/@open-pencil/core/assets/InterVariable.ttf', {}))
    : new Response(null, { status: 404 }))
  const text = graph.createNode('TEXT', page.id, { text: 'Sale', fontFamily: 'Missing Font' })
  view.editor.replaceGraph(graph)
  view.editor.select([text.id])
  await vi.waitFor(() => expect(view.button('Choose replacement')).toBeDefined(), { timeout: 10_000 })
  return { ...view, text }
}

test('the replacement dialog keeps Cut away from the selected layer until closed', async () => {
  const { editor, root, button, text } = await openWithMissingFont()
  const canCut = () => !window.dispatchEvent(new Event('beforecut', { cancelable: true }))
  expect(canCut()).toBe(true)
  click(button('Choose replacement'))
  await nextTick()
  const dialog = findAll(root, node => node.tag === 'dialog' && node['aria-labelledby'] === 'fonts-title')[0]!
  expect(dialog.open).toBe(true)
  const cut = Object.assign(new Event('cut', { cancelable: true }), { clipboardData: { setData() {} } })
  const replaceAll = findAll(dialog, node => node.tag === 'button' && textContent(node) === 'Replace all')[0]
  expect(replaceAll).toBeDefined()
  Object.defineProperty(cut, 'target', { value: replaceAll })
  window.dispatchEvent(cut)
  expect(editor.graph.getNode(text.id)).toBeDefined()
  expect(canCut()).toBe(false)
  dialog.open = false
  ;(dialog.onClose as () => void)()
  await nextTick()
  expect(canCut()).toBe(true)
})

test.each(['change font', 'delete'])('an ordinary edit clears the last missing font warning on %s', async action => {
  const { editor, button, text } = await openWithMissingFont()
  if (action === 'delete') editor.deleteSelected()
  else editor.updateNodeWithUndo(text.id, { fontFamily: 'Inter' })
  await vi.waitFor(() => expect(!!button('Choose replacement')).toBe(false), { timeout: 10_000 })
})

test('Undo and Redo follow typing, undo, redo and new typing within one text session', async () => {
  const { editor, page, button } = await mountWithText()
  const title = editor.graph.createNode('TEXT', page.id, { text: 'Bake sale' })
  editor.startTextEditing(title.id)
  const type = (text: string) => {
    editor.textEditor!.selectAll()
    editor.textEditor!.insert(text, title)
    editor.updateTextEditNode(title.id, { text: editor.textEditor!.state!.text })
    editor.requestRender()
    return nextTick()
  }
  await nextTick()
  expect(button('Undo').disabled).toBe(true)
  await type('Sunday market')
  expect(button('Undo').disabled).toBe(false)
  expect(button('Undo').title).toBe('Undo Edit text')
  click(button('Undo'))
  await nextTick()
  expect(title.text).toBe('Bake sale')
  expect(button('Redo').disabled).toBe(false)
  click(button('Redo'))
  expect(title.text).toBe('Sunday market')
  editor.undoAction()
  await type('Monday market')
  expect(button('Redo').disabled).toBe(true)
  expect(button('Undo').disabled).toBe(false)
})

test('Easy reports the tablet layout to CSS when typing shortens 1024 × 768 to 1024 × 390', async () => {
  const { root } = await mountWithText()
  vi.stubEnv('PHONE', 'true')
  onTestFinished(() => { vi.unstubAllEnvs() })
  vi.stubGlobal('navigator', { maxTouchPoints: 5 })
  const toggleAttribute = vi.fn()
  const documentElement = { toggleAttribute, hasAttribute: (name: string) => toggleAttribute.mock.lastCall?.[0] === name && toggleAttribute.mock.lastCall[1] }
  vi.stubGlobal('document', { documentElement, activeElement: { closest: (selector: string) => selector.includes('textarea') } })
  async function resize(innerWidth: number, innerHeight: number) {
    Object.assign(window, { innerWidth, innerHeight })
    window.dispatchEvent(new Event('resize'))
    await nextTick()
  }
  const band = () => findAll(root, node => node.class === 'editor-main')[0]!['data-band']
  await resize(1024, 768)
  expect(band()).toBe('medium')
  await resize(1024, 390)
  expect(documentElement.hasAttribute('data-keyboard-took')).toBe(true)
  expect(band()).toBe('medium')
  await resize(390, 768)
  expect(band()).toBe('phone')
})

test('a phone has the zoom buttons at the end of the settings, off the design', async () => {
  const { root, editor } = await mountWithText()
  const zoomIn = () => {
    const bar = findAll(root, node => node.class === 'easy-selection-bar')[0]!
    return findAll(bar, node => node['aria-label'] === 'Zoom in')
  }
  expect(zoomIn()).toHaveLength(0)
  Object.assign(window, { innerWidth: 390, innerHeight: 664 })
  window.dispatchEvent(new Event('resize'))
  await nextTick()
  expect(zoomIn()).toHaveLength(1)
  const { zoom } = editor.state
  click(zoomIn()[0]!)
  expect(editor.state.zoom).toBeGreaterThan(zoom)
  const styles = readFileSync('src/editor/ZoomControl.vue', 'utf8')
  expect(styles).toContain('.editor-main[data-band="phone"] .canvas-stage > .zoom-control { display: none; }')
  expect(styles).toContain('#editor-appearance:not([hidden]) ~ .editor-main .canvas-stage > .zoom-control { display: flex; }')
  // Adjust picture takes the place of the other settings only.
  const panel = readFileSync('src/editor/PictureAdjustments.vue', 'utf8')
  expect(panel).toContain(':global(.editor-main:has(#adjust-picture) .easy-selection-bar > :not(.zoom-control)),')
})

test('nobody reads "Empty page" while their design is still opening', async () => {
  resetFixture()
  vi.mocked(downloadDimensions).mockReturnValue(null)
  const { app, ready, root } = mount('?template=flyer/bake-sale-flyer')
  onTestFinished(() => { app.unmount(); vi.mocked(downloadDimensions).mockReturnValue({ width: 1080, height: 1080 }); vi.unstubAllGlobals() })
  const empty = () => findAll(root, node => node.class === 'selection-hint' && textContent(node) === 'Empty page')
  expect(empty()).toHaveLength(0)
  ready()
  await vi.waitFor(() => expect(empty()).toHaveLength(1), { timeout: 10_000 })
})

test('on a phone, Text and Layers replace each other in the left panel', async () => {
  const { root, button } = await mountWithText()
  Object.assign(window, { innerWidth: 320, innerHeight: 640 })
  window.dispatchEvent(new Event('resize'))
  const panels = () => findAll(root, node => node.class === 'easy-panel').map(node => node.id)
  click(button('Text'))
  await nextTick()
  expect(panels()).toEqual(['easy-text-panel'])
  click(button('Layers'))
  await nextTick()
  expect(panels()).toEqual(['easy-layers-panel'])
  click(button('Text'))
  await nextTick()
  expect(panels()).toEqual(['easy-text-panel'])
  expect(button('Layers')['aria-expanded']).toBe(false)
})

test('the saved Layers panel opens once its dock is mounted', async () => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === PANEL_STORAGE_KEY ? 'Layers' : null })
  const { button } = await mountWithText()
  expect(button('Close Layers panel')).toBeDefined()
  expect(button('Layers')['aria-expanded']).toBe(true)
})

test('a fitted slide stays centred and fully visible when Layers opens and closes', async () => {
  const { editor, page, root, button } = await mountWithText()
  const stage = findAll(root, node => node.class === 'canvas-stage')[0]!
  editor.graph.createNode('FRAME', page.id, { width: 1600, height: 900 })
  Object.assign(stage, { clientWidth: 1200, clientHeight: 800 })
  editor.setViewportSize(1200, 800)
  editor.zoomToFit()
  const right = () => editor.state.panX + 1600 * editor.state.zoom
  expect(right()).toBeCloseTo(1155)
  stage.clientWidth = 900
  click(button('Layers'))
  await nextTick()
  expect(right()).toBeCloseTo(855)
  stage.clientWidth = 1200
  click(button('Close Layers panel'))
  await nextTick()
  expect(right()).toBeCloseTo(1155)
})

test('Adjust picture keeps the fitted Etsy banner in view with the dock closed at 900 × 900', async () => {
  const { editor, page, root, button } = await mountWithText()
  const stage = findAll(root, node => node.class === 'canvas-stage')[0]!
  const closed = 900 - 81 // rail with its border
  const opened = closed - 281 // dock with its border
  Object.assign(stage, { clientWidth: closed, clientHeight: 780 })
  Object.assign(window, { innerWidth: 900, innerHeight: 900 })
  window.dispatchEvent(new Event('resize'))
  const template = getTemplate('banner/etsy-shop-banner')!
  vi.stubGlobal('fetch', async (url: string) => new Response(await readFile('public' + decodeURIComponent(url))))
  const [rootFrame] = await engine.loadTemplateIntoGraph(editor.graph, page.id, await template.loadTree(), { pictures: template.pictures })
  const banner = editor.graph.getNode(rootFrame!.id)!
  editor.zoomToFit()
  const vase = editor.graph.getAllNodes().find(node => node.name === 'Vase photo')!
  editor.select([vase.id])
  selectedNode.value = vase
  selectedCount.value = 1
  await nextTick()
  const right = () => editor.state.panX + (banner.x + banner.width) * editor.state.zoom
  expect(right()).toBeCloseTo(closed - 45)
  stage.clientWidth = opened
  click(button('Adjust picture'))
  await nextTick()
  expect(button('Close Adjust picture panel')).toBeDefined()
  expect(right()).toBeCloseTo(opened - 45)
  stage.clientWidth = closed
  click(button('Close Adjust picture panel'))
  await nextTick()
  expect(right()).toBeCloseTo(closed - 45)
})

test('keyboard Add text starts typing at the centre of the panned and zoomed view', async () => {
  const { editor, button } = await mountWithText()
  editor.setViewportSize(800, 600)
  editor.state.panX = 40
  editor.state.zoom = 2
  click(button('Text'))
  await nextTick()
  click(button('Add text'))
  expect(editor.getSelectedNode()).toMatchObject({ type: 'TEXT', x: 180, y: 150, text: '' })
  expect(editor.textEditor!.isActive).toBe(true)
  editor.undoAction()
  expect(editor.graph.getChildren(editor.state.currentPageId)).toHaveLength(0)
})

test('words added in Easy view land on top of the design where they are clicked, readable there, and move nothing', async () => {
  const { editor, page, root, button, key } = await mountWithText()
  const design = editor.graph.createNode('FRAME', page.id, { width: 1080, height: 1080, layoutMode: 'VERTICAL', primaryAxisSizing: 'FIXED', counterAxisSizing: 'FIXED',
    fills: [{ type: 'SOLID', color: { r: 0.05, g: 0.05, b: 0.2, a: 1 }, opacity: 1, visible: true }] })
  const title = editor.graph.createNode('TEXT', design.id, { text: 'Bake sale', width: 300, height: 40 })
  const { x, y } = title
  expect(key('hidden-tools')).toBeUndefined()
  click(button('Text'))
  await nextTick()
  click(button('Add text'), 1)
  const stage = findAll(root, n => n.class === 'canvas-stage')[0]!
  const event = { button: 0, clientX: 500, clientY: 400, stopPropagation() {}, preventDefault() {} }
  for (const type of ['mousedown', 'mouseup']) (stage[type] as (press: Partial<MouseEvent>) => void)(event)
  expect(editor.getSelectedNode()).toMatchObject({ type: 'TEXT', text: '', parentId: design.id, x: 500, y: 364, fontSize: 60, layoutPositioning: 'ABSOLUTE' })
  expect(editor.textEditor!.isActive).toBe(true)
  expect(editor.state.activeTool).toBe('SELECT')
  expect(title).toMatchObject({ x, y })
  await nextTick()
  expect(button('Undo').disabled).toBe(false)
  click(button('Done'))
  await nextTick()
  expect(editor.graph.getChildren(design.id)).toEqual([title])
  expect(button('Undo').disabled).toBe(true)
})

test('during canvas typing Tab moves to Done before the engine can indent', async () => {
  const { editor, page, button } = await mountWithText()
  const title = editor.graph.createNode('TEXT', page.id, { name: 'Headline', text: 'Bake sale' })
  const input = new EventTarget()
  vi.stubGlobal('document', { querySelector: () => input })
  editor.startTextEditing(title.id)
  await nextTick()
  const done = button('Done')
  done.focus = vi.fn()
  const tab = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Tab' })
  input.dispatchEvent(tab)
  expect(tab.defaultPrevented).toBe(true)
  expect(done.focus).toHaveBeenCalledOnce()
})

test('the canvas leaves Tab and Shift+Tab to the browser even before a control has focus', async () => {
  const { ignore } = await mountWithText()
  for (const shiftKey of [false, true]) expect(ignore({ key: 'Tab', shiftKey } as KeyboardEvent)).toBe(true)
  expect(ignore({ key: 'Enter', target: { tagName: 'A' } } as unknown as KeyboardEvent)).toBe(true)
})

test('Enter on a font disclosure stays out of the canvas shortcuts', async () => {
  const { ignore } = await mountWithText()
  const target = { tagName: 'SUMMARY', closest: () => null }
  expect(ignore({ key: 'Enter', target } as unknown as KeyboardEvent)).toBe(true)
})

test('Space on either font disclosure toggles it without reaching the canvas hand tool', async () => {
  const { root, button } = await mountWithText()
  const saved = userFontFamilies.value
  const local = computerFontFamilies.value
  onTestFinished(() => { userFontFamilies.value = saved; computerFontFamilies.value = local })
  userFontFamilies.value = ['Saved']
  computerFontFamilies.value = ['Local']
  click(button('Text'))
  await nextTick()
  const disclosures = findAll(root, node => node.tag === 'summary')
  expect(disclosures).toHaveLength(2)
  for (const disclosure of disclosures) {
    const space = Object.assign(new Event('keydown', { cancelable: true }), { key: ' ' })
    ;(disclosure.onKeydown as EventListener | undefined)?.(space)
    expect(space.cancelBubble).toBe(true)
    expect(space.defaultPrevented).toBe(false)
  }
})

test('Enter types in a text only while nothing locks it, and shows a layer without parts its settings', async () => {
  const { editor, page, key } = await mountWithText()
  const group = editor.graph.createNode('GROUP', page.id, { locked: true })
  const text = editor.graph.createNode('TEXT', group.id)
  editor.select([text.id])
  expect(key('open-layer')).toBeUndefined()
  editor.graph.updateNode(group.id, { locked: false })
  expect(key('open-layer')).toBe(false)
  editor.graph.updateNode(text.id, { locked: true })
  expect(key('open-layer')).toBeUndefined()
  const focus = vi.fn()
  vi.stubGlobal('document', { querySelector: (selector: string) => (selector.startsWith('.easy-selection-bar') ? { focus } : null) })
  editor.select([editor.graph.createNode('RECTANGLE', page.id).id])
  expect(key('open-layer')).toBeUndefined()
  expect(focus).toHaveBeenCalledTimes(1)
})

test('Enter opens onto layers that can be edited: hidden and locked ones stay closed', async () => {
  const { editor, page, key } = await mountWithText()
  const [first, second, locked] = [{}, {}, { locked: true }].map(changes => editor.graph.createNode('FRAME', page.id, changes))
  const child = (parent: string, changes = {}) => editor.graph.createNode('RECTANGLE', parent, changes).id
  const [one, two] = [child(first!.id), child(second!.id)]
  child(first!.id, { locked: true })
  child(second!.id, { visible: false })
  child(locked!.id)
  editor.select([first!.id])
  key('open-layer')
  expect([...editor.state.selectedIds]).toEqual([one])
  editor.select([first!.id, second!.id, locked!.id])
  key('open-layer')
  expect([...editor.state.selectedIds]).toEqual([one, two])
  editor.select([])
  key('open-layer')
  expect([...editor.state.selectedIds]).toEqual([second!.id])
  // Set to draw its first layer on top, a design opens onto that one.
  const stacked = editor.graph.createNode('FRAME', page.id, { layoutMode: 'VERTICAL', itemReverseZIndex: true })
  const [top] = [child(stacked.id), child(stacked.id)]
  editor.select([stacked.id])
  key('open-layer')
  expect([...editor.state.selectedIds]).toEqual([top])
})

test('arrows and keys that change a layer pass a locked one by', async () => {
  const { editor, page, ignore, key } = await mountWithText()
  const layer = editor.graph.createNode('RECTANGLE', page.id, { locked: true })
  const arrow = { key: 'ArrowLeft' } as KeyboardEvent
  editor.select([layer.id])
  expect(ignore(arrow)).toBe(true)
  expect(key('skip-locked')).toBe(true)
  editor.graph.updateNode(layer.id, { locked: false })
  expect(ignore(arrow)).toBe(false)
  expect(key('skip-locked')).toBe(false)
})

test('Tab enters the controls from the page and keeps sibling navigation on the canvas', async () => {
  const { editor, page, ignore } = await mountWithText()
  editor.select([editor.graph.createNode('RECTANGLE', page.id).id])
  const tab = (tagName: string) => ignore({ key: 'Tab', target: { tagName } } as unknown as KeyboardEvent)
  expect(tab('BODY')).toBe(true)
  expect(tab('CANVAS')).toBe(false)
})

test('the canvas takes focus, Tab leaves it when nothing is selected and Enter opens one layer at a time', async () => {
  const { editor, page, root, ignore, key } = await mountWithText()
  const canvas = findAll(root, node => node.tag === 'canvas-surface')[0]!
  expect(canvas.tabindex).toBe('0')
  expect(textContent(findAll(root, node => node.id === canvas['aria-describedby'])[0])).toContain('F6 goes to its settings')
  const tab = () => ignore({ key: 'Tab', target: { tagName: 'CANVAS' } } as unknown as KeyboardEvent)
  expect(tab()).toBe(true)
  const group = editor.graph.createNode('FRAME', page.id)
  const under = editor.graph.createNode('RECTANGLE', group.id)
  const over = editor.graph.createNode('RECTANGLE', group.id)
  const press = () => key('open-layer')
  press()
  expect([...editor.state.selectedIds]).toEqual([group.id])
  expect(tab()).toBe(false)
  press()
  expect([...editor.state.selectedIds]).toEqual([over.id])
  editor.selectNextSibling()
  expect([...editor.state.selectedIds]).toEqual([under.id])
})

test('a slow upload shows Cancel, then progress at five seconds, and Cancel stops it', async () => {
  const { root, button } = await mountWithText()
  vi.useFakeTimers()
  onTestFinished(() => { vi.useRealTimers() })
  let signal: AbortSignal | undefined
  vi.spyOn(easy, 'addPicture').mockImplementation((_editor, _file, request) => {
    signal = request
    return new Promise(() => {})
  })
  click(button('Uploads'))
  await nextTick()
  const input = findAll(root, node => node.accept === 'image/png,image/jpeg,image/webp')[0]!
  markRaw(input).click = () => (input.onchange as () => void)()
  input.files = [{ name: 'Cover.png' }]
  click(button('Add picture'))
  const bar = () => findAll(root, node => node.tag === 'progress')
  await vi.advanceTimersByTimeAsync(300)
  expect(button('Cancel')).toBeDefined()
  expect(bar()).toHaveLength(0)
  await vi.advanceTimersByTimeAsync(4700)
  expect(bar()).toHaveLength(1)
  click(button('Cancel'))
  await nextTick()
  expect(signal?.aborted).toBe(true)
  expect(bar()).toHaveLength(0)
})

test('Escape inside a tool panel or the selection bar bypasses canvas deselection', async () => {
  const { ignore } = await mountWithText()
  for (const place of ['.easy-panel', '.easy-selection-bar', '#designer-properties']) {
    const target = { closest: (selector: string) => selector.split(', ').includes(place) }
    expect(ignore({ key: 'Escape', target } as unknown as KeyboardEvent)).toBe(true)
  }
  expect(ignore({ key: 'Escape' } as KeyboardEvent)).toBe(false)
})

test('the selection bar says when the selected layer is locked, whatever its kind', async () => {
  const { editor, page, root } = await mountWithText()
  const bar = () => textContent(findAll(root, node => node.class === 'easy-selection-bar')[0])
  for (const type of ['RECTANGLE', 'TEXT'] as const) {
    const layer = editor.graph.createNode(type, page.id, { name: type, locked: true })
    editor.select([layer.id])
    selectedNode.value = layer
    selectedCount.value = 1
    await nextTick()
    expect(bar()).toMatch(new RegExp(`${type}\\s*Locked`))
  }
})

test('a click on text edits nothing while the saved design is loading', async () => {
  vi.stubGlobal('indexedDB', { open: () => ({}) }) // browser storage that never answers
  const { editor, page, root } = await mountWithText('?doc=slow')
  vi.spyOn(editor, 'hitTestAtPoint').mockReturnValue(editor.graph.createNode('TEXT', page.id))
  const start = vi.spyOn(editor, 'startTextEditing')
  const stage = findAll(root, n => n.class === 'canvas-stage')[0]!
  for (const type of ['mousedown', 'mouseup']) {
    (stage[type] as (event: Partial<MouseEvent>) => void)({ button: 0, clientX: 10, clientY: 10 })
  }
  expect(start).not.toHaveBeenCalled()
  expect(() => editor.createShape('TEXT', 0, 0, 10, 10)).toThrow(/read-only/)
})

test('canvas text errors use the selection bar log, message and Retry', async () => {
  const { editor, page, root, error, button } = await mountWithText()
  const title = editor.graph.createNode('TEXT', page.id)
  vi.spyOn(editor, 'hitTestAtPoint').mockReturnValue(title)
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(editor, 'startTextEditing').mockImplementationOnce(() => { throw new Error('boom') })
  const stage = findAll(root, n => n.class === 'canvas-stage')[0]!
  for (const type of ['mousedown', 'mouseup']) {
    const fire = stage[type] as (event: Partial<MouseEvent>) => void
    fire({ button: 0, clientX: 10, clientY: 10 })
  }
  await nextTick()
  expect(log).toHaveBeenCalledWith('design.easy.text_edit_failed', 'edit', expect.any(Error))
  expect(error()).toContain('Couldn’t open text for editing.')
  const first = liveMessage(root, 'Couldn’t open text for editing.')
  vi.mocked(editor.startTextEditing).mockImplementationOnce(() => { throw new Error('boom') })
  click(button('Retry'))
  await nextTick()
  expect(liveMessage(root, 'Couldn’t open text for editing.') === first).toBe(false)
  click(button('Retry'))
  expect(editor.state.editingTextId).toBe(title.id)
})

test('the selection bar finishes typing before a size change and shows font failures with Retry', async () => {
  const { editor, page, root, button } = await mountWithText()
  const text = editor.graph.createNode('TEXT', page.id, { text: 'Before', fontSize: 20, fontFamily: 'Inter' })
  editor.select([text.id])
  editor.startTextEditing(text.id)
  editor.textEditor!.selectAll()
  editor.textEditor!.insert('After', text)
  editor.updateTextEditNode(text.id, { text: editor.textEditor!.state!.text })
  const settings = easy.easySelection(editor, text.id)!
  const load = vi.spyOn(settings, 'setFont').mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce()
  vi.spyOn(easy, 'easySelection').mockReturnValue(settings)
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  selectedNode.value = text
  selectedCount.value = 1
  await nextTick()
  const size = findAll(root, node => node['aria-label'] === 'Font size in px')[0]!
  expect(size.value).toBe(20)
  const changeSize = size.onChange as (event: object) => void
  changeSize({ target: { valueAsNumber: 36, validity: { valid: true } } })
  await nextTick()
  expect(text.fontSize).toBe(36)
  expect(editor.undo.stacks.undo.map(step => step.label)).toEqual(['Edit text', 'Font size 36 px'])
  click(button('Undo'))
  expect(text.fontSize).toBe(20)
  expect(text.text).toBe('After')
  click(button('Undo'))
  expect(text.text).toBe('Before')
  const font = findAll(root, node => node.tag === 'select')[0]!
  expect(textContent(font)).toContain('Inter')
  const changeFont = font.onChange as (event: object) => void
  const target = { value: 'Lora' }
  changeFont({ target })
  await vi.waitFor(() => expect(textContent(findAll(root, node => node.role === 'alert')[0])).toContain('Font missing. Choose a replacement.'), { timeout: 10_000 })
  expect(target.value).toBe('Inter')
  expect(log).toHaveBeenCalledWith('design.easy.font_failed', expect.any(Error))
  click(button('Retry'))
  expect(load).toHaveBeenCalledTimes(2)
})

test('a font that failed on one design says nothing about the next, though its layer has the same id', async () => {
  const { editor, page, root, button } = await mountWithText()
  const [next, words] = [engine.createDesignEditor(), { text: 'Words', fontFamily: 'Inter' }]
  const text = editor.graph.createNode('TEXT', page.id, words)
  // As in a file opened a second time.
  const twin = next.editor.graph.createNodeWithId(text.id, 'TEXT', next.page.id, words)
  expect(twin.id).toBe(text.id)
  editor.select([text.id])
  const settings = easy.easySelection(editor, text.id)!
  vi.spyOn(settings, 'setFont').mockRejectedValueOnce(new Error('offline'))
  vi.spyOn(easy, 'easySelection').mockReturnValueOnce(settings)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  selectedNode.value = text
  selectedCount.value = 1
  await nextTick()
  const changeFont = findAll(root, node => node.tag === 'select')[0]!.onChange as (event: object) => void
  changeFont({ target: { value: 'Lora' } })
  await vi.waitFor(() => expect(textContent(findAll(root, node => node.role === 'alert')[0])).toContain('Font missing'), { timeout: 10_000 })
  editor.replaceGraph(next.editor.graph)
  selectedNode.value = twin
  await nextTick()
  expect(button('Edit text')).toBeDefined()
  expect(findAll(root, node => node.role === 'alert')).toHaveLength(0)
})

test('Uploads and Colors share one panel and cancellation keeps the selected picture and history', async () => {
  const { editor, page, root, button } = await mountWithText()
  const canvas = findAll(root, node => node.tag === 'canvas-root')[0]
  click(button('Uploads'))
  await nextTick()
  expect(button('Add picture').disabled).toBe(false)
  const shape = editor.graph.createNode('RECTANGLE', page.id, {
    fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 0.5 }, visible: true, opacity: 1 }],
  })
  editor.select([shape.id])
  selectedNode.value = shape
  selectedCount.value = 1
  click(button('Colors'))
  await nextTick()
  expect(button('Add picture')).toBeUndefined()
  const panel = findAll(root, node => node.id === 'easy-colors-panel')[0]!
  const colour = findAll(panel, node => node.type === 'color')[0]!
  expect(textContent(panel)).toContain('Fill color')
  const change = colour.onChange as (event: object) => void
  change({ target: { value: '#ff0000' } })
  await nextTick()
  expect(shape.fills[0]?.color).toEqual({ r: 1, g: 0, b: 0, a: 0.5 })
  const fileInput = findAll(root, node => node.accept === 'image/png,image/jpeg,image/webp')[0]!
  fileInput.click = vi.fn()
  click(button('Replace picture'))
  expect(fileInput.click).toHaveBeenCalledOnce()
  expect(editor.undo.stacks.undo.map(step => step.label)).toEqual(['Color #FF0000'])
  expect(findAll(root, node => node.tag === 'canvas-root')[0]).toBe(canvas)
  expect(findAll(root, node => node.class === 'button-main')).toHaveLength(1)
})

test('a failed upload’s Retry goes with its page, so it never adds the picture to another one', async () => {
  const { editor, root, button } = await mountWithText()
  const other = editor.graph.createNode('CANVAS', editor.graph.rootId, { name: 'Second' })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(easy, 'addPicture').mockRejectedValue(new Error('damaged'))
  click(button('Uploads'))
  await nextTick()
  const input = findAll(root, node => node.accept === 'image/png,image/jpeg,image/webp')[0]!
  markRaw(input).click = () => (input.onchange as () => void)()
  input.files = [{ name: 'Cover.png' }]
  click(button('Add picture'))
  await vi.waitFor(() => expect(button('Retry')).toBeDefined(), { timeout: 10_000 })
  await editor.switchPage(other.id)
  await nextTick()
  expect(button('Retry')).toBeUndefined()
  expect(button('Add picture').disabled).toBe(false)
})

test('a failed text edit’s Retry goes with its design, whose layer ids the next one can share', async () => {
  const { editor, page, root, error, button } = await mountWithText()
  const title = editor.graph.createNode('TEXT', page.id)
  vi.spyOn(editor, 'hitTestAtPoint').mockReturnValue(title)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(editor, 'startTextEditing').mockImplementationOnce(() => { throw new Error('boom') })
  const stage = findAll(root, n => n.class === 'canvas-stage')[0]!
  for (const type of ['mousedown', 'mouseup']) {
    (stage[type] as (event: Partial<MouseEvent>) => void)({ button: 0, clientX: 10, clientY: 10 })
  }
  await nextTick()
  expect(button('Retry')).toBeDefined()
  editor.replaceGraph(engine.createDesignEditor().editor.graph)
  await nextTick()
  expect(error()).toBe('')
  expect(button('Retry')).toBeUndefined()
})

function stubFontImport() {
  vi.stubGlobal('indexedDB', createStubIndexedDB().idb)
  vi.stubGlobal('FontFace', class { async load() { return this } })
  vi.stubGlobal('document', { fonts: new Set() })
}

test('a missing face names the font, offers Open font file and clears when the file is picked', async () => {
  const { readFileSync } = await import('node:fs')
  const { editor, root, button } = await mountWithText()
  stubFontImport()
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const { graph, page } = engine.createDesignEditor()
  graph.createNode('TEXT', page.id, { text: 'Title', fontFamily: 'Titillium Web', fontWeight: 900 })
  editor.replaceGraph(graph)
  await vi.waitFor(() => expect(textContent(root)).toContain('Titillium Web Black. Font missing.'), { timeout: 10_000 })
  expect(button('Open font file')).toBeDefined()
  expect(button('Use fonts on this computer')).toBeUndefined()
  const input = findAll(root, node => node.accept === '.ttf,.otf,.woff,.woff2')[0]!
  const canvas = { focus: vi.fn() }
  Object.assign(document, { activeElement: button('Open font file'), querySelector: () => canvas })
  const banner = input.parent as Node
  banner.contains = (node: Node) => banner.children.includes(node)
  markRaw(input).files = [new File([readFileSync('public/fonts/titilliumweb/TitilliumWeb-Black.ttf')], 'renamed.ttf')]
  await (input.onChange as () => Promise<void>)()
  await vi.waitFor(() => expect(textContent(root)).not.toContain('Font missing.'), { timeout: 10_000 })
  expect(canvas.focus).toHaveBeenCalledOnce()
})

async function chooseFamily({ editor, page, root, button }: Awaited<ReturnType<typeof mountWithText>>,
  family: string, picker: 'Font' | 'Text' = 'Font') {
  const text = editor.graph.createNode('TEXT', page.id, { text: 'Title', fontFamily: 'Inter',
    styleRuns: [{ start: 1, length: 2, style: { fontWeight: 700, fontSize: 24 } }] })
  editor.select([text.id])
  selectedNode.value = text
  selectedCount.value = 1
  await nextTick()
  const font = findAll(root, node => node.tag === 'select')[0]!
  const options = findAll(font, node => node.tag === 'option' && !node.disabled).map(textContent)
  expect(options).toContain(family)
  expect(new Set(options).size).toBe(options.length)
  const change = font.onChange as (event: object) => void
  if (picker === 'Text') click(button(family))
  else change({ target: { value: family } })
  await vi.waitFor(() => expect(text.fontFamily).toBe(family), { timeout: 10_000 })
  expect(button(family).disabled).toBe(false)
  return text
}

test('a file outside the catalogue can be applied from Font after opening it in Text', async () => {
  const design = await mountWithText()
  stubFontImport()
  click(design.button('Text'))
  await nextTick()
  const input = findAll(design.root, node => node.accept === '.ttf,.otf,.woff,.woff2')[0]!
  markRaw(input).files = [fontFile('public/fonts/bebasneue/BebasNeue-Regular.ttf', { 'Bebas Neue': 'Local Sans' })]
  await (input.onChange as () => Promise<void>)()
  expect(textContent(design.root)).toContain('Local Sans is saved in this browser.')
  await chooseFamily(design, 'Local Sans')
})

test.each(['Font', 'Text'] as const)('%s applies an imported family whose only face is Book', async picker => {
  const design = await mountWithText()
  stubFontImport()
  const { addUserFont } = await import('../engine/user-fonts.ts')
  const family = await addUserFont(fontFile('public/fonts/bebasneue/BebasNeue-Regular.ttf', {
    'Bebas Neue': 'Local Book', Regular: 'Book',
  }))
  expect(family).toBe('Local Book')
  click(design.button('Text'))
  await nextTick()
  const text = await chooseFamily(design, family, picker)
  expect(text.fontStyle).toBe('Book')
  expect(text.styleRuns[0]?.style).toMatchObject({ fontStyle: 'Book', fontSize: 24 })
})

test('the Text panel asks only on a press and Font applies a granted computer family', async () => {
  const design = await mountWithText()
  const { button, root } = design
  const fonts = await import('../engine/user-fonts.ts')
  const file = fontFile('public/fonts/titilliumweb/TitilliumWeb-Regular.ttf', {
    'Titillium Web': 'Example Sans',
  })
  const read = vi.spyOn(file, 'arrayBuffer')
  const queryLocalFonts = vi.fn(async () => [
    { family: 'Example Sans', style: 'Regular', fullName: 'Example Sans Regular', postscriptName: 'ExampleSans-Regular',
      blob: async () => file },
    { family: 'Inter', style: 'SemiBold', fullName: 'Inter SemiBold', postscriptName: 'Inter-SemiBold',
      blob: async () => fontFile('node_modules/@open-pencil/core/assets/Inter-SemiBold.ttf', {}) },
  ])
  Object.assign(window, { queryLocalFonts })
  onTestFinished(() => { fonts.computerFontFamilies.value = [] })
  click(button('Text'))
  await nextTick()
  expect(queryLocalFonts).not.toHaveBeenCalled()
  click(button('Use fonts on this computer'))
  await vi.waitFor(() => expect(textContent(root)).toContain('Example Sans'), { timeout: 10_000 })
  expect(queryLocalFonts).toHaveBeenCalledOnce()
  expect(read).not.toHaveBeenCalled()
  await chooseFamily(design, 'Example Sans')
  expect(read).toHaveBeenCalled()
})

test('opening a template reports its unavailable font without an edit', async () => {
  const { templateTree } = await import('../engine/template-tree.ts')
  const { getTemplate } = await import('../templates/catalogue.ts')
  const id = 'flyer/bake-sale-flyer'
  vi.spyOn(getTemplate(id)!, 'loadTree').mockResolvedValue(templateTree('<Text font="Missing Template">Title</Text>'))
  load.mockImplementationOnce(engine.loadTemplateIntoGraph)
  const { root } = await mountWithText('?template=' + id)
  await vi.waitFor(() => expect(textContent(root)).toContain('Missing Template Regular. Font missing.'), { timeout: 10_000 })
})

test('mounting an existing design checks its fonts immediately', async () => {
  const design = engine.createDesignEditor()
  design.graph.createNode('TEXT', design.page.id, { text: 'Title', fontFamily: 'Missing Title' })
  const { root } = await mountWithText('', design)
  await vi.waitFor(() => expect(textContent(root)).toContain('Missing Title Regular. Font missing.'), { timeout: 10_000 })
})

test('a history event before the page is set does not try to check the graph', async () => {
  resetFixture()
  const { app, ready } = mount('')
  onTestFinished(() => { app.unmount(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  ready()
  await nextTick()
  for (const listener of state.listeners.get('history:changed') ?? []) listener()
  await nextTick()
  await nextTick()
  expect(log).not.toHaveBeenCalledWith('design.font.check_failed', expect.anything())
})

test('the missing font banner keeps the file picker and leaves the computer list in Text', async () => {
  const { editor, page, root, button } = await mountWithText()
  const { computerFontFamilies } = await import('../engine/user-fonts.ts')
  onTestFinished(() => { computerFontFamilies.value = [] })
  editor.graph.createNode('TEXT', page.id, { text: 'Title', fontFamily: 'Missing Heading' })
  computerFontFamilies.value = ['Installed Example']
  await vi.waitFor(() => expect(button('Open font file')).toBeDefined(), { timeout: 10_000 })
  expect(textContent(root)).not.toContain('Installed Example')
  click(button('Text'))
  await nextTick()
  expect(textContent(root)).toContain('Installed Example')
})

test('an edit during a font check still repaints when the latest check finishes', async () => {
  const { editor } = await mountWithText()
  const fonts = await import('../engine/user-fonts.ts')
  const check = fonts.missingFonts
  const pending = Promise.withResolvers<void>()
  onTestFinished(() => { pending.resolve(); fonts.computerFontFamilies.value = [] })
  const checks = vi.spyOn(fonts, 'missingFonts').mockImplementationOnce(async (...args) => {
    await pending.promise
    return check(...args)
  })
  const invalidateAllPictures = vi.fn()
  vi.spyOn(editor, 'renderer', 'get').mockReturnValue({ invalidateAllPictures } as typeof editor.renderer)
  const repaint = vi.spyOn(editor, 'requestRepaint')
  fonts.computerFontFamilies.value = ['Installed Example']
  await nextTick()
  expect(checks).toHaveBeenCalledOnce()
  editor.createShape('RECTANGLE', 0, 0, 10, 10)
  await nextTick()
  expect(checks).toHaveBeenCalledTimes(2)
  pending.resolve()
  await Promise.all(checks.mock.results.map(result => result.value))
  await nextTick()
  expect(invalidateAllPictures).toHaveBeenCalledOnce()
  expect(repaint).toHaveBeenCalledOnce()
})

test('Retry announces a repeated text tool error', async () => {
  const { editor, root, button } = await mountWithText()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(editor, 'setTool').mockImplementation(() => { throw new Error('boom') })
  click(button('Text'))
  await nextTick()
  click(button('Add text'), 1)
  await nextTick()
  const first = liveMessage(root, 'Couldn’t switch to the Text tool.')
  click(button('Retry'))
  await nextTick()
  expect(liveMessage(root, 'Couldn’t switch to the Text tool.') === first).toBe(false)
})

test('Text offers only visible lettering, including inside groups', async () => {
  const { editor, page, root, button } = await mountWithText()
  const group = editor.graph.createNode('GROUP', page.id, { visible: false })
  editor.graph.createNode('TEXT', group.id, { text: 'Inside hidden group' })
  editor.graph.createNode('TEXT', page.id, { text: 'Hidden', visible: false })
  const headline = editor.graph.createNode('TEXT', page.id, { text: 'Headline' })
  click(button('Text'))
  await nextTick()
  const fields = findAll(root, node => node.tag === 'textarea')
  expect(fields.map(field => field.value)).toEqual(['Headline'])
  editor.graph.updateNode(headline.id, { visible: false })
  ;(fields[0]!.onInput as (event: object) => void)({ target: { value: 'Late', selectionStart: 4 } })
  expect(headline.text).toBe('Headline')
})

test('a panel edit in an imported file unbinds only the words in the same Undo step', async () => {
  const { editor, page, root, button } = await mountWithText()
  const { graph } = editor
  const brand = graph.createCollection('Brand')
  const title = graph.createNode('TEXT', page.id, { name: 'Headline', text: 'Big Sale', fontSize: 32 })
  editor.bindVariable(title.id, 'text', graph.createVariable('Headline', 'STRING', brand.id, title.text).id)
  editor.bindVariable(title.id, 'fontSize', graph.createVariable('Size', 'FLOAT', brand.id, title.fontSize).id)
  await engine.openFigBytes(editor, await engine.serializeDocument(editor))
  const layer = editor.graph.getNode(title.id)!
  const original = structuredClone(layer.boundVariables)
  expect(original.text).toBeDefined()
  expect(original.fontSize).toBeDefined()
  click(button('Text'))
  await nextTick()
  const field = findAll(root, node => node.tag === 'textarea')[0]!
  ;(field.onInput as (event: object) => void)({ target: { value: 'Market', selectionStart: 6 } })
  expect(layer.boundVariables).toEqual({ fontSize: original.fontSize })
  const reopened = engine.createDesignEditor().editor
  onTestFinished(() => reopened.dispose())
  await engine.openFigBytes(reopened, await engine.serializeDocument(editor))
  expect(reopened.graph.getNode(layer.id)?.text).toBe('Market')
  editor.undoAction()
  expect(layer).toMatchObject({ text: 'Big Sale', boundVariables: original })
  editor.redoAction()
  expect(layer).toMatchObject({ text: 'Market', boundVariables: { fontSize: original.fontSize } })
})

function focusField(field: ReturnType<typeof findAll>[number]) {
  ;(field.onFocus as () => void)()
  return async (value: string, inputType = 'insertText', selectionStart = value.length, data?: string) => {
    Object.assign(field, { value, selectionStart })
    ;(field.onInput as (event: object) => void)({ target: field, inputType, data })
    await nextTick()
  }
}

async function componentPanel() {
  const { editor, page, root, button } = await mountWithText()
  const { graph } = editor
  const card = graph.createNode('COMPONENT', page.id, { name: 'Card', width: 200, height: 80 })
  const headline = graph.createNode('TEXT', card.id, { name: 'Headline', text: 'Big Sale' })
  const instance = graph.createInstance(card.id, page.id)!
  const reopened = engine.createDesignEditor().editor
  onTestFinished(() => reopened.dispose())

  async function focus(target: 'component' | 'instance') {
    await engine.openFigBytes(editor, await engine.serializeDocument(editor))
    click(button('Text'))
    await nextTick()
    const field = findAll(root, node => node.tag === 'textarea')[target === 'instance' ? 1 : 0]!
    return focusField(field)
  }
  async function edit(target: 'component' | 'instance') {
    const input = await focus(target)
    await input('Market')
    await input('Market day')
    return input
  }
  async function reopen() {
    await engine.openFigBytes(reopened, await engine.serializeDocument(editor))
    return reopened.graph
  }
  return { editor, graph, card, headline, instance, focus, edit, reopen }
}

async function underlinedHeadline() {
  const panel = await componentPanel()
  const { editor, graph, card, headline, instance, focus } = panel
  const styleRuns = [{ start: 4, length: 4, style: { textDecoration: 'UNDERLINE' as const } }]
  editor.updateNode(headline.id, { styleRuns })
  graph.syncInstances(card.id)
  const input = await focus('instance')
  const copy = () => editor.graph.getChildren(instance.id)[0]!
  expect(copy().styleRuns).toMatchObject(styleRuns)
  async function typeOverSelection(words: string, tail = '') {
    for (let end = 1; end <= words.length; end++) await input(words.slice(0, end) + tail, 'insertText', end, words[end - 1])
  }
  return { ...panel, input, typeOverSelection, copy, styleRuns }
}

test('native Undo of a second replacement in one focused field restores the shifted underline through save and reopen', async () => {
  const { input, typeOverSelection, copy, reopen, instance } = await underlinedHeadline()
  await typeOverSelection('Huge', ' Sale')
  const before = { text: 'Huge Sale', styleRuns: [{ start: 5, length: 4, style: { textDecoration: 'UNDERLINE' } }] }
  expect(copy()).toMatchObject(before)
  await typeOverSelection('Huge Sale today')
  expect(copy().styleRuns).toEqual([])
  await input('Huge Sale', 'historyUndo')
  expect(copy()).toMatchObject(before)
  expect((await reopen()).getChildren(instance.id)[0]).toMatchObject(before)
  await input('Huge Sale today', 'historyRedo')
  expect(copy()).toMatchObject({ text: 'Huge Sale today', styleRuns: [] })
})

test.each(['Big Sale today', 'Big Sale'])('native Undo after retyping “%s” restores the original underline and inheritance', async replacement => {
  const { editor, card, headline, instance, input, typeOverSelection, copy, styleRuns, reopen } = await underlinedHeadline()
  await typeOverSelection(replacement)
  expect(copy().styleRuns).toEqual([])
  await input('Big Sale', 'historyUndo')
  expect(copy().styleRuns).toMatchObject(styleRuns)
  await input(replacement, 'historyRedo')
  expect(copy()).toMatchObject({ text: replacement, styleRuns: [] })
  await input('Big Sale', 'historyUndo')
  const saved = await reopen()
  expect(saved.getChildren(instance.id)[0]).toMatchObject({ text: 'Big Sale', styleRuns })
  for (const design of [editor.graph, saved]) {
    design.updateNode(headline.id, { text: 'Tomorrow', styleRuns: [] })
    design.syncInstances(card.id)
    expect(design.getChildren(instance.id)[0]).toMatchObject({ text: 'Tomorrow', styleRuns: [] })
  }
})

test('editing inherited text in the panel persists the unbind on just that instance', async () => {
  const { editor, graph, headline, instance, edit, reopen } = await componentPanel()
  const word = graph.createVariable('Headline', 'STRING', graph.createCollection('Brand').id, headline.text)
  editor.bindVariable(headline.id, 'text', word.id)
  await edit('instance')
  const saved = await reopen()
  const copy = saved.getChildren(instance.id)[0]!
  expect(copy.text).toBe('Market day')
  expect(copy.boundVariables.text).toBeUndefined()
  expect(saved.getNode(headline.id)!.text).toBe('Big Sale')
  expect(saved.getNode(headline.id)!.boundVariables.text).toBeDefined()

  const layer = editor.graph.getChildren(instance.id)[0]!
  editor.undoAction()
  expect(layer.text).toBe('Big Sale')
  expect(layer.boundVariables.text).toBeDefined()
  editor.redoAction()
  expect(layer.text).toBe('Market day')
  expect(layer.boundVariables.text).toBeUndefined()
})

test('editing a main component in the panel saves its text property default with the headline', async () => {
  const { editor, card, headline, instance, edit, reopen } = await componentPanel()
  editor.exposeComponentProperty(headline.id, 'TEXT', 'Headline')
  await edit('component')
  const saved = await reopen()
  expect(saved.getNode(headline.id)!.text).toBe('Market day')
  expect(saved.getNode(card.id)!.componentPropertyDefinitions[0]!.defaultValue).toBe('Market day')
  expect(saved.getChildren(instance.id)[0]!.text).toBe('Market day')

  const component = editor.graph.getNode(card.id)!
  editor.undoAction()
  expect(editor.graph.getNode(headline.id)!.text).toBe('Big Sale')
  expect(component.componentPropertyDefinitions[0]!.defaultValue).toBe('Big Sale')
  editor.redoAction()
  expect(component.componentPropertyDefinitions[0]!.defaultValue).toBe('Market day')
})

test('editing an assigned instance headline survives a main font change and reopening', async () => {
  const { editor, card, headline, instance, edit, reopen } = await componentPanel()
  const property = editor.exposeComponentProperty(headline.id, 'TEXT', 'Headline')!
  editor.setInstanceComponentProperty(instance.id, property, 'Assigned')
  await edit('instance')
  const assignment = () => Object.values(editor.graph.getNode(instance.id)!.componentPropertyAssignments)
  const copy = () => editor.graph.getChildren(instance.id)[0]!
  expect(copy().text).toBe('Market day')
  editor.updateNode(headline.id, { fontSize: 40 })
  editor.graph.syncInstances(card.id)
  expect(copy()).toMatchObject({ text: 'Market day', fontSize: 40 })
  expect(assignment()).toEqual(['Market day'])
  const saved = await reopen()
  expect(saved.getChildren(instance.id)[0]!.text).toBe('Market day')
  expect(Object.values(saved.getNode(instance.id)!.componentPropertyAssignments)).toEqual(['Market day'])
  expect(saved.getNode(card.id)!.componentPropertyDefinitions[0]!.defaultValue).toBe('Big Sale')
  editor.undoAction()
  expect(assignment()).toEqual(['Assigned'])
  expect(copy().text).toBe('Assigned')
  editor.redoAction()
  expect(assignment()).toEqual(['Market day'])
})

test.each(['plain', 'variable'])('native Undo returns a %s headline to inheritance and keeps other instance overrides', async kind => {
  const { editor, graph, card, headline, instance, edit, reopen } = await componentPanel()
  if (kind === 'variable') {
    const word = graph.createVariable('Headline', 'STRING', graph.createCollection('Brand').id, headline.text)
    editor.bindVariable(headline.id, 'text', word.id)
  }
  editor.updateNode(graph.getChildren(instance.id)[0]!.id, { fontSize: 36 })
  const input = await edit('instance')
  await input('Big Sale', 'historyUndo')
  if (kind === 'variable') {
    await input('Market day', 'historyRedo')
    expect(editor.graph.getChildren(instance.id)[0]!.text).toBe('Market day')
    await input('Big Sale', 'historyUndo')
    expect(editor.graph.getChildren(instance.id)[0]!.boundVariables.text).toBeDefined()
    editor.graph.unbindVariable(headline.id, 'text')
  }
  editor.updateNode(headline.id, { text: 'New sale', fontSize: 48 })
  editor.graph.syncInstances(card.id)
  expect(editor.graph.getChildren(instance.id)[0]).toMatchObject({ text: 'New sale', fontSize: 36 })
  const saved = await reopen()
  expect(saved.getChildren(instance.id)[0]).toMatchObject({ text: 'New sale', fontSize: 36 })
  saved.updateNode(headline.id, { text: 'Tomorrow' })
  saved.syncInstances(card.id)
  expect(saved.getChildren(instance.id)[0]!.text).toBe('Tomorrow')
})

const longWord = 'a'.repeat(200)
const backspaces = Array.from(longWord, (_, i) => 'Big ' + longWord.slice(0, -i - 1))
test.each([
  { deletion: 'selected word', word: 'Sale', values: ['Big '] },
  { deletion: 'grouped backspaces', word: 'Sale', values: ['Big Sal', 'Big Sa', 'Big S', 'Big '] },
  { deletion: '200 grouped backspaces', word: longWord, values: backspaces },
  { deletion: '200 grouped backspaces then a paste', word: longWord, values: backspaces, paste: 'New' },
  { deletion: '200 grouped backspaces after typing', word: longWord, values: backspaces, prefix: 'Old ' },
])('native Undo of $deletion in the focused field restores the underline through save and reopen', async ({ word, values, prefix = 'Big ', paste }) => {
  const { editor, page, root, button, ignore } = await mountWithText()
  const text = 'Big ' + word
  const styleRuns = [{ start: 4, length: word.length, style: { textDecoration: 'UNDERLINE' as const } }]
  const layer = editor.graph.createNode('TEXT', page.id, { text: prefix + word, styleRuns })
  click(button('Text'))
  await nextTick()
  const field = findAll(root, node => node.tag === 'textarea')[0]!
  const input = focusField(field)
  if (layer.text !== text) await input(text, 'insertText', 3)
  expect(layer.styleRuns).toEqual(styleRuns)
  for (const value of values) await input(value, 'deleteContentBackward')
  if (paste) {
    await input('Big ' + paste, 'insertFromPaste')
    await input('Big ', 'historyUndo')
  }
  expect(layer.styleRuns).toEqual([])
  expect(ignore({ key: 'z', ctrlKey: true, target: { tagName: 'TEXTAREA' } } as unknown as KeyboardEvent)).toBe(true)
  await input(text, 'historyUndo')
  const reopened = engine.createDesignEditor().editor
  onTestFinished(() => reopened.dispose())
  await engine.openFigBytes(reopened, await engine.serializeDocument(editor))
  expect(reopened.graph.getNode(layer.id)).toMatchObject({ text, styleRuns })
  await input('Big ', 'historyRedo')
  expect(layer).toMatchObject({ text: 'Big ', styleRuns: [] })
  await input(text, 'historyUndo')
  expect(layer.styleRuns).toEqual(styleRuns)
})

test('panel input cannot erase imported path lettering when its font is unavailable', async () => {
  const { editor, page, root, button, error } = await mountWithText()
  const layer = editor.graph.createNode('TEXT', page.id, { name: 'Badge', text: 'A', fontFamily: 'Unavailable' })
  click(button('Text'))
  await nextTick()
  const field = findAll(root, node => node.tag === 'textarea')[0]!
  const origin = { x: 0, y: 0 }
  const textPathData = {
    network: {
      vertices: [origin, { x: 100, y: 0 }], regions: [],
      segments: [{ start: 0, end: 1, tangentStart: origin, tangentEnd: origin }],
    },
    normalizedSize: { x: 100, y: 1 }, forward: true, tValue: 0,
  }
  const derivedTextGlyphs = [{ x: 0, y: 0, fontSize: 12, commandsBlob: new Uint8Array([1, 2]) }]
  // The layer can change before Vue replaces the previous field.
  editor.graph.updateNode(layer.id, { textPathData, derivedTextGlyphs })
  ;(field.onInput as (event: object) => void)({ target: { value: 'B', selectionStart: 1 } })
  await nextTick()
  expect(layer).toMatchObject({ text: 'A', textPathData, derivedTextGlyphs })
  expect(findAll(root, node => node.tag === 'textarea')).toHaveLength(0)
  click(button('Edit on canvas'))
  await nextTick()
  expect(error()).toContain('original font')
  expect(editor.state.editingTextId).toBeNull()
  expect(editor.undo.canUndo).toBe(false)
})

test.each([
  { action: 'insert', before: 'A\nBold', after: 'A!\nNew\nBold', caret: 6 },
  { action: 'delete', before: 'A!\nNew\nBold', after: 'A\nBold', caret: 1 },
  { action: 'replace', before: 'A\nBold', after: 'A\nStrong', caret: 8 },
  { action: 'repeat a letter before a styled one', before: 'ABold', after: 'ABBold', caret: 2 },
])('panel edits keep formatting through save and undo when you $action', async ({ before, after, caret }) => {
  const { editor, page, root, button } = await mountWithText()
  const formatting = (text: string) => {
    const word = text.endsWith('Bold') ? 'Bold' : 'Strong'
    return {
      text,
      styleRuns: [{ start: text.indexOf(word), length: word.length, style: { fontWeight: 700 } }],
      textParagraphs: text.split('\n').map(line => line.endsWith(word)
        ? { listType: 'ORDERED' as const, indentation: 1 }
        : { listType: 'NONE' as const, indentation: 0 }),
    }
  }
  const layer = editor.graph.createNode('TEXT', page.id, formatting(before))
  click(button('Text'))
  await nextTick()
  const field = findAll(root, node => node.tag === 'textarea')[0]!
  ;(field.onInput as (event: object) => void)({ target: { value: after, selectionStart: caret } })
  expect(layer).toMatchObject(formatting(after))
  const reopened = engine.createDesignEditor().editor
  onTestFinished(() => reopened.dispose())
  await engine.openFigBytes(reopened, await engine.serializeDocument(editor))
  expect(reopened.graph.getNode(layer.id)).toMatchObject(formatting(after))
  editor.undoAction()
  expect(layer).toMatchObject(formatting(before))
})

test('canvas shortcuts stay off throughout the accessibility dialog', async () => {
  const { button, root } = await mountWithText()
  const active = vi.mocked(useEditorKeyboard).mock.lastCall![0]!.active as () => boolean
  expect(active()).toBe(true)
  await click(button('Accessibility check'))
  expect(active()).toBe(false)
  const dialog = findAll(root, node => node['aria-labelledby'] === 'audit-title')[0]!
  ;(dialog.onClose as () => void)()
  await nextTick()
  expect(active()).toBe(true)
})

test('phone-back closes an open panel on a phone layout, leaves open dialogs to the shell, skips saving an untouched design, and waits to save an edit before leaving', async () => {
  resetFixture()
  const stub = createStubIndexedDB()
  vi.stubGlobal('indexedDB', stub.idb)
  const doc = Object.assign(new EventTarget(), { querySelectorAll: () => [] })
  vi.stubGlobal('document', doc)
  let url = '/editor/?job=flyer'
  const assign = vi.fn()
  const history = { replaceState: (_: unknown, __: string, next: string) => { url = next } }
  vi.stubGlobal('window', Object.assign(new EventTarget(), {
    innerWidth: 390, innerHeight: 844,
    location: { search: '?job=flyer', pathname: '/editor/', assign }, history,
  }))
  const { app, ready, root } = mountComponent(EditorApp)
  onTestFinished(() => {
    app.unmount()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  ready()
  await nextTick()

  // Open the Text panel on phone layout.
  const textButton = findAll(root, node => node.tag === 'button' && node.title === 'Text')[0]!
  click(textButton)
  await nextTick()
  expect(findAll(root, node => node.id === 'easy-text-panel')).toHaveLength(1)

  // With the Download dialog open over the panel, phone-back lets the shell close the dialog first.
  const downloadButton = findAll(root, node => node.tag === 'button' && textContent(node) === 'Download')[0]!
  click(downloadButton)
  await nextTick()
  expect(findAll(root, isDownloadDialog)).toHaveLength(1)
  const overDialog = new Event('phone-back', { cancelable: true })
  doc.dispatchEvent(overDialog)
  expect(overDialog.defaultPrevented).toBe(false)
  expect(findAll(root, node => node.id === 'easy-text-panel')).toHaveLength(1)

  // Close the dialog, then phone-back closes the open phone panel and prevents going back.
  ;(findAll(root, isDownloadDialog)[0]!.onClose as () => void)()
  await nextTick()
  const closePanelEvent = new Event('phone-back', { cancelable: true })
  doc.dispatchEvent(closePanelEvent)
  await nextTick()
  expect(closePanelEvent.defaultPrevented).toBe(true)
  expect(findAll(root, node => node.id === 'easy-text-panel')).toHaveLength(0)

  // On an untouched design (idle), phone-back lets the shell go back without saving a blank document.
  serializeDocument.mockClear()
  const untouchedLeave = new Event('phone-back', { cancelable: true })
  doc.dispatchEvent(untouchedLeave)
  expect(untouchedLeave.defaultPrevented).toBe(false)
  await Promise.resolve()
  await Promise.resolve()
  expect(serializeDocument).not.toHaveBeenCalled()
  expect(await createBrowserStore(stub.idb).list()).toEqual([])
  expect(assign).not.toHaveBeenCalled()

  // After an edit, phone-back prevents immediate navigation, waits for serialization and IDB write, then leaves.
  editor.state.sceneVersion++
  await nextTick()
  const slowSerialize = Promise.withResolvers<Uint8Array>()
  serializeDocument.mockImplementationOnce(() => slowSerialize.promise)
  const editedLeave = new Event('phone-back', { cancelable: true })
  doc.dispatchEvent(editedLeave)
  expect(editedLeave.defaultPrevented).toBe(true)
  expect(assign).not.toHaveBeenCalled()

  slowSerialize.resolve(new Uint8Array([1, 2, 3]))
  await vi.waitFor(() => expect(assign).toHaveBeenCalledExactlyOnceWith('/'), { timeout: 10_000 })
  expect(url).toMatch(/\?doc=/)
  expect(await createBrowserStore(stub.idb).list()).toHaveLength(1)

  // When saving fails on phone-back, the person stays with a warning, and a second Back press lets the shell leave.
  assign.mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  editor.state.sceneVersion++
  await nextTick()
  stub.failNextWrite = new Error('Full')
  const failedLeave = new Event('phone-back', { cancelable: true })
  doc.dispatchEvent(failedLeave)
  expect(failedLeave.defaultPrevented).toBe(true)
  await vi.waitFor(() => expect(textContent(root)).toContain('Press Back again to leave without it.'), { timeout: 10_000 })
  expect(assign).not.toHaveBeenCalled()

  const confirmLeave = new Event('phone-back', { cancelable: true })
  doc.dispatchEvent(confirmLeave)
  expect(confirmLeave.defaultPrevented).toBe(false)
})

test('Android Download and ClearingNotice Save as file show a visible “Saved to Downloads.” confirmation and announce it', async () => {
  resetFixture()
  phoneState.phone = 'android'
  phoneState.save.mockResolvedValue(true)
  const { idb } = createStubIndexedDB()
  vi.stubGlobal('indexedDB', idb)
  const storageData = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storageData.get(key) ?? null,
    setItem: (key: string, value: string) => { storageData.set(key, value) },
  })
  vi.stubGlobal('navigator', { storage: { persist: vi.fn(async () => false) } })
  const body = {}
  const doc = Object.assign(new EventTarget(), { body, activeElement: body as unknown })
  vi.stubGlobal('document', doc)
  const design = engine.createDesignEditor()
  vi.mocked(createDesignEditor).mockReturnValueOnce(design)
  vi.mocked(useEditor).mockReturnValue(design.editor)
  vi.mocked(exportDesign).mockResolvedValue({ data: new Uint8Array([1]), mimeType: 'image/png', extension: 'png', warnings: [] })
  const { app, ready, root, error } = mount('')
  onTestFinished(() => {
    app.unmount()
    design.editor.dispose()
    vi.mocked(useEditor).mockReset()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  ready()
  await nextTick()

  const visibleSaved = () => findAll(root, node =>
    node.tag === 'div' && typeof node.class === 'string' && node.class.split(' ').includes('shell-saved') && textContent(node).includes('Saved to Downloads.'))
  const downloadButton = findAll(root, node => node.tag === 'button' && textContent(node) === 'Download')[0]!
  downloadButton.focus = vi.fn()

  // 1. Download -> Save on Android shows visible confirmation beside the live region.
  click(downloadButton)
  await nextTick()
  await (findAll(root, node => node.tag === 'form')[0]!.onSubmit as (event: Partial<Event>) => Promise<void>)({ preventDefault() {} })
  await vi.waitFor(() => expect(error()).toContain('Saved to Downloads.'), { timeout: 10_000 })
  expect(visibleSaved()).toHaveLength(1)

  // Dismissing from keyboard removes the visible confirmation and restores focus to Download.
  const dismiss = findAll(visibleSaved()[0]!, node => node.tag === 'button' && textContent(node) === 'Dismiss')[0]!
  doc.activeElement = dismiss
  click(dismiss)
  await nextTick()
  expect(visibleSaved()).toHaveLength(0)
  expect(downloadButton.focus).toHaveBeenCalledOnce()

  // 2. Trigger ClearingNotice (persistent = false), then press its Save as file button.
  design.editor.state.sceneVersion++
  await nextTick()
  window.dispatchEvent(new Event('pagehide'))
  await vi.waitFor(() => expect(findAll(root, node => node.class === 'shell-notice' && node.role === 'status')).toHaveLength(1), { timeout: 10_000 })

  const clearingStrip = findAll(root, node => node.class === 'shell-notice' && node.role === 'status')[0]!
  const clearingSave = findAll(clearingStrip, node => node.tag === 'button' && textContent(node) === 'Save as file')[0]!
  await (clearingSave.onClick as () => Promise<void>)()
  await vi.waitFor(() => expect(error()).toContain('Saved to Downloads.'), { timeout: 10_000 })
  expect(findAll(root, node => node.class === 'shell-notice' && node.role === 'status')).toHaveLength(0)
  expect(visibleSaved()).toHaveLength(1)
})
