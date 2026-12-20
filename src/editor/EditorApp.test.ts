// @vitest-environment vue-client
import { createRenderer, nextTick, reactive, ref } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { createBrowserStore } from '../storage/browser-store.ts'
import { createStubIndexedDB } from '../storage/stub-idb.ts'
import EditorApp from './EditorApp.vue'

type HistoryListener = () => void

const state = vi.hoisted(() => ({
  listeners: new Map<string, Set<HistoryListener>>(),
  canUndo: false,
  canRedo: false,
  undoLabel: null as string | null,
  redoLabel: null as string | null,
}))

const editor = vi.hoisted(() => ({
  state: null as unknown as {
    activeTool: string
    editingTextId: string | null
    selectedIds: Set<string>
    sceneVersion: number
    documentName: string
    nodeEditState: null
    penState: null
    pencilState: null
  },
  graph: { closest: () => undefined },
  undo: {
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
  zoomToFit: vi.fn(),
  dispose: vi.fn(),
  undoAction: vi.fn(),
  redoAction: vi.fn(),
  setTool: vi.fn((tool: string) => { editor.state.activeTool = tool }),
  startTextEditing: vi.fn((id: string) => { editor.state.editingTextId = id }),
  commitTextEdit: vi.fn(() => { editor.state.editingTextId = null }),
}))

const load = vi.hoisted(() => vi.fn())
const openFigBytes = vi.hoisted(() => vi.fn())
const serializeDocument = vi.hoisted(() => vi.fn(async () => new Uint8Array([1])))
const selectedNode = ref<{ id: string; type: string; name: string; locked?: boolean } | null>(null)
const selectedCount = ref(0)
editor.state = reactive({
  activeTool: 'SELECT',
  editingTextId: null as string | null,
  selectedIds: new Set<string>(),
  sceneVersion: 0,
  documentName: 'Untitled',
  nodeEditState: null,
  penState: null,
  pencilState: null,
})

vi.mock('../engine/index.ts', () => ({
  createDesignEditor: () => ({ editor, page: { id: 'page' }, graph: editor.graph }),
  provideEditor: vi.fn(),
  useEditor: () => editor,
  useSelectionState: () => ({ selectedNode, selectedCount }),
  downloadDimensions: () => ({ width: 1080, height: 1080 }),
  isRaster: () => false,
  openFigBytes,
  serializeDocument,
  loadTemplateIntoGraph: load,
  useEditorKeyboard: vi.fn(),
  CanvasRoot: 'canvas-root',
  CanvasSurface: 'canvas-surface',
}))

type Node = {
  tag?: string
  text?: string
  children: Node[]
  [key: string]: unknown
}

function textContent(node: Node | undefined): string {
  if (!node) return ''
  return (node.text ?? '') + node.children.map(textContent).join('')
}

function findAll(root: Node, predicate: (node: Node) => boolean): Node[] {
  const out: Node[] = []
  if (predicate(root)) out.push(root)
  for (const child of root.children) out.push(...findAll(child, predicate))
  return out
}

function mount(search: string) {
  vi.stubGlobal('window', { location: { search } })
  const root: Node = { tag: 'root', children: [] }
  let canvas: Node | undefined
  const noop = () => {}

  const renderer = createRenderer<Node, Node>({
    createElement(tag) {
      const node: Node = { tag, children: [], addEventListener: noop, removeEventListener: noop, focus: noop }
      if (tag === 'canvas-root') canvas = node
      return node
    },
    patchProp(element, key, _, value) { element[key] = value },
    setElementText(element, text) { element.text = text },
    createText: (text) => ({ text, children: [] }),
    createComment: () => ({ children: [] }),
    setText(node, text) { node.text = text },
    insert(child, parent, anchor) {
      const existing = parent.children.indexOf(child)
      if (existing >= 0) parent.children.splice(existing, 1)
      const anchorIndex = anchor ? parent.children.indexOf(anchor) : -1
      if (anchorIndex >= 0) parent.children.splice(anchorIndex, 0, child)
      else parent.children.push(child)
      child.parent = parent
    },
    remove(child) {
      const parent = child?.parent as Node | undefined
      if (!parent) return
      const index = parent.children.indexOf(child)
      if (index >= 0) parent.children.splice(index, 1)
      child.parent = undefined
    },
    parentNode: (node) => (node?.parent as Node | null) ?? null,
    nextSibling(node) {
      const parent = node?.parent as Node | undefined
      if (!parent) return null
      const index = parent.children.indexOf(node)
      return index >= 0 ? (parent.children[index + 1] ?? null) : null
    },
  })

  const app = renderer.createApp(EditorApp)
  app.mount(root)
  return {
    app,
    root,
    ready: () => ((canvas?.onReady ?? canvas?.onReadyOnce) as () => void)?.(),
    error: () => textContent(findAll(root, (node) => node.role === 'alert')[0]),
  }
}

function resetFixture() {
  vi.clearAllMocks()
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
  const { app, ready, error: message } = mount('?template=' + id)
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
  if (error) expect(editor.zoomToFit).not.toHaveBeenCalled()
})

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
  expect(editor.undoAction).toHaveBeenCalledTimes(1)

  // Failed undo logs a named event and offers inline Retry.
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  editor.undoAction.mockImplementationOnce(() => { throw new Error('boom') })
  ;(undoButton().onClick as () => void)()
  await nextTick()

  expect(errorSpy).toHaveBeenCalledWith('design.history.undo_failed', expect.any(Error))
  const alert = findAll(root, (node) => node.role === 'alert')[0]!
  expect(textContent(alert)).toContain('Couldn’t undo that step.')
  const retry = findAll(alert, (node) => node.tag === 'button' && textContent(node) === 'Retry')[0]!
  ;(retry.onClick as () => void)()
  expect(editor.undoAction).toHaveBeenCalledTimes(3)

  app.unmount()
  expect(state.listeners.get('history:changed')?.size ?? 0).toBe(0)
  expect(editor.dispose).toHaveBeenCalledTimes(1)
})

test('Easy Text panel opens on press, activates the engine Text tool and keeps Download as the sole main fill', async () => {
  resetFixture()
  const { app, root } = mount('')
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
  ;(addText.onClick as () => void)()
  await nextTick()

  expect(editor.setTool).toHaveBeenCalledWith('TEXT')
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
  expect(findAll(missing.root, (node) => node.role === 'alert' && textContent(node).includes('Retry'))).toHaveLength(1)
})
