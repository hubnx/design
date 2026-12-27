// @vitest-environment vue-client
import { createRenderer, defineComponent, h, nextTick, onMounted, onUnmounted } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import type { Editor, SceneGraph, SceneNode } from '../engine/index.ts'
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { VIEW_STORAGE_KEY } from './view.ts'
import { LayerThumbnails } from '../engine/designer.ts'

const harness = vi.hoisted(() => ({
  mounts: 0,
  unmounts: 0,
  editor: null as Editor | null,
  graph: null as SceneGraph | null,
  page: null as SceneNode | null,
  triggerReady: null as (() => void) | null,
  keys: null as null | {
    ignore: (event: KeyboardEvent) => boolean
    shortcuts: { id: string; run: () => unknown }[]
  },
}))

vi.mock('../engine/index.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../engine/index.ts')>()
  const CanvasRoot = defineComponent({
    emits: ['ready', 'failed'],
    setup(_, { emit, slots }) {
      onMounted(() => { harness.mounts++; harness.triggerReady = () => emit('ready') })
      onUnmounted(() => { harness.unmounts++ })
      return () => h('canvas-root', slots.default?.())
    },
  })
  const CanvasSurface = defineComponent({ setup: () => () => h('canvas-surface') })
  return {
    ...actual,
    createDesignEditor() {
      const created = actual.createDesignEditor()
      const [kit, renderer] = [{}, {}] as Parameters<typeof created.editor.setCanvasKit>
      created.editor.setCanvasKit(kit, renderer)
      created.editor.removeCanvasRenderer(renderer)
      harness.editor = created.editor
      harness.graph = created.graph
      harness.page = created.page
      return created
    },
    CanvasRoot,
    CanvasSurface,
    useEditorKeyboard(options: NonNullable<typeof harness.keys>) { harness.keys = options },
  }
})

import EditorApp from './EditorApp.vue'

type Node = {
  tag?: string
  text?: string
  children: Node[]
  parent?: Node
  focus: ReturnType<typeof vi.fn>
  [key: string]: unknown
}

const textContent = (node: Node | undefined): string =>
  node ? (node.text ?? '') + node.children.map(textContent).join('') : ''

function findAll(root: Node, predicate: (node: Node) => boolean): Node[] {
  const out: Node[] = []
  if (predicate(root)) out.push(root)
  for (const child of root.children) out.push(...findAll(child, predicate))
  return out
}

function createMemoryStorage() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v) },
    removeItem: (k: string) => { data.delete(k) },
    clear: () => { data.clear() },
    get length() { return data.size },
    key: (i: number) => [...data.keys()][i] ?? null,
  }
}

function mountEditor(width = 1280, height = 900, initialStorage?: Record<string, string>) {
  harness.mounts = 0
  harness.unmounts = 0
  const storage = createMemoryStorage()
  for (const [k, v] of Object.entries(initialStorage ?? {})) storage.setItem(k, v)
  const listeners = new Map<string, Set<EventListener>>()
  const win = {
    innerWidth: width,
    innerHeight: height,
    location: { search: '' },
    addEventListener(type: string, fn: EventListener) {
      const set = listeners.get(type) ?? new Set()
      set.add(fn)
      listeners.set(type, set)
    },
    removeEventListener(type: string, fn: EventListener) { listeners.get(type)?.delete(fn) },
    dispatchResize(w: number, h: number) {
      win.innerWidth = w
      win.innerHeight = h
      for (const fn of listeners.get('resize') ?? []) fn(new Event('resize'))
    },
    /** A key or the pointer, as the window hears it before anything in the page does. */
    press(type: 'keydown' | 'pointerdown', key?: string) { for (const fn of listeners.get(type) ?? []) fn({ type, key } as unknown as Event) },
  }
  vi.stubGlobal('window', win)
  vi.stubGlobal('localStorage', storage)

  const root: Node = { tag: 'root', children: [], focus: vi.fn() }
  const renderer = createRenderer<Node, Node>({
    createElement(tag) {
      const node: Node = {
        tag, children: [], focus: vi.fn(), scrollIntoView: () => {},
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        addEventListener(type: string, fn: EventListener) { node[`__ev_${type}`] = fn },
        removeEventListener(type: string) { delete node[`__ev_${type}`] },
      }
      return node
    },
    patchProp(el, key, _, value) { el[key] = value },
    setElementText(el, text) { el.text = text },
    createText: (text) => ({ text, children: [], focus: vi.fn() }),
    createComment: () => ({ children: [], focus: vi.fn() }),
    setText(node, text) { node.text = text },
    insert(child, parent, anchor) {
      const i = parent.children.indexOf(child)
      if (i >= 0) parent.children.splice(i, 1)
      const a = anchor ? parent.children.indexOf(anchor) : -1
      if (a >= 0) parent.children.splice(a, 0, child)
      else parent.children.push(child)
      child.parent = parent
    },
    remove(child) {
      const p = child?.parent
      if (!p) return
      const i = p.children.indexOf(child)
      if (i >= 0) p.children.splice(i, 1)
      child.parent = undefined
    },
    parentNode: (n) => n?.parent ?? null,
    nextSibling(n) {
      const p = n?.parent
      if (!p) return null
      const i = p.children.indexOf(n)
      return i >= 0 ? (p.children[i + 1] ?? null) : null
    },
  })

  const app = renderer.createApp(EditorApp)
  app.mount(root)
  harness.triggerReady?.()
  // A test that mounts twice unstubs between the two unmounts, so each puts its own window back.
  onTestFinished(() => { vi.stubGlobal('window', win); app.unmount(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

  const button = (label: string) => findAll(root, (n) =>
    n.tag === 'button' && (textContent(n).trim() === label || String(n['aria-label'] ?? '').startsWith(label)))[0]
  const click = (node: Node | undefined, event: Record<string, unknown> = { detail: 1 }) => {
    expect(node, 'expected clickable node').toBeTruthy()
    ;(node!.onClick as (e: Record<string, unknown>) => void)(event)
  }
  return { root, storage, win, editor: harness.editor!, graph: harness.graph!, page: harness.page!, button, click }
}

test('a panel that takes some of the canvas leaves a design shown whole, and a view the person chose where it was', async () => {
  const { root, editor, graph, page, win, button, click } = mountEditor(390, 844)
  const stage = findAll(root, node => node.class === 'canvas-stage')[0]!
  Object.assign(stage, { clientWidth: 390, clientHeight: 640 })
  win.dispatchResize(390, 843)
  await nextTick()
  const frame = graph.createNode('FRAME', page.id, { width: 100, height: 200 })
  editor.zoomToFit()
  const foot = () => frame.height * editor.state.zoom + editor.state.panY
  expect(foot()).toBeCloseTo(640 - 16)

  stage.clientHeight = 480
  click(button('Text'))
  await nextTick()
  expect(foot()).toBeCloseTo(480 - 16)

  editor.setZoomAroundPoint(4, 0, 0)
  const { panX, panY } = editor.state
  stage.clientHeight = 420
  click(button('Colours'))
  await nextTick()
  expect(editor.state).toMatchObject({ zoom: 4, panX, panY })
})

test('switching to Designer and back keeps the two field visits in separate Undo steps', async () => {
  const { graph, page, root, button, click } = mountEditor()
  const title = graph.createNode('TEXT', page.id, { text: 'Headline' })
  const date = graph.createNode('TEXT', page.id, { text: 'Saturday' })
  const edit = (before: string, value: string) => {
    const field = findAll(root, node => node.tag === 'textarea' && node.value === before)[0]!
    ;(field.onFocus as () => void)()
    ;(field.onInput as (event: object) => void)({ target: { value, selectionStart: value.length }, inputType: 'insertText' })
  }
  click(button('Text'))
  await nextTick()
  edit(title.text, 'Market')
  click(button('Designer'))
  await nextTick()
  click(button('Easy'))
  await nextTick()
  edit(date.text, 'Sunday')
  await nextTick()
  expect(date.text).toBe('Sunday')
  click(button('Undo'))
  expect(date.text).toBe('Saturday')
  expect(title.text).toBe('Market')
})

test('switching Easy <-> Designer keeps one editor, one canvas mount, page, selection, zoom and Undo', async () => {
  const { editor, graph, storage, button, click } = mountEditor()
  const zoomSpy = vi.spyOn(editor, 'zoomToFit')

  // Prepare an edited non-default page with selection and custom zoom.
  const page2 = graph.addPage('Poster page')
  await editor.switchPage(page2.id)
  const frame = graph.createNode('FRAME', page2.id, { name: 'Hero', x: 0, y: 0, width: 400, height: 300 })
  const headline = graph.createNode('TEXT', frame.id, { name: 'Headline', x: 20, y: 20, width: 200, height: 40, text: 'Old headline' })
  editor.updateNodeWithUndo(headline.id, { text: 'New headline' }, 'Edit headline')
  editor.select([headline.id])
  editor.state.zoom = 1.75
  editor.state.panX = 80
  editor.state.panY = -30
  await nextTick()

  expect(harness.mounts).toBe(1)
  expect(harness.unmounts).toBe(0)
  expect(button('Easy')?.['aria-pressed']).toBe(true)

  // Switch to Designer.
  click(button('Designer'))
  await nextTick()

  expect(storage.data.get(VIEW_STORAGE_KEY)).toBe('designer')
  expect(harness.mounts).toBe(1)
  expect(harness.unmounts).toBe(0)
  expect(zoomSpy).not.toHaveBeenCalled()
  expect(editor.graph).toBe(graph)
  expect(editor.state.currentPageId).toBe(page2.id)
  expect([...editor.state.selectedIds]).toEqual([headline.id])
  expect(editor.state.zoom).toBe(1.75)
  expect(editor.state.panX).toBe(80)
  expect(editor.state.panY).toBe(-30)

  // Undo the pre-switch edit directly from Designer.
  click(button('Undo'))
  await nextTick()
  expect(graph.getNode(headline.id)?.text).toBe('Old headline')

  // Switch back to Easy; canvas stays mounted once and document state holds.
  click(button('Easy'))
  await nextTick()
  expect(harness.mounts).toBe(1)
  expect(harness.unmounts).toBe(0)
  expect(editor.state.currentPageId).toBe(page2.id)
  expect(editor.state.zoom).toBe(1.75)
})

test('Pages, Layers (frontmost-first, nested selection, visibility, lock, empty state) and toolbar tools operate on the live document', async () => {
  const { root, editor, graph, page, button, click } = mountEditor(1280, 900, { [VIEW_STORAGE_KEY]: 'designer' })
  await nextTick()

  // Empty page 1 shows §8 empty action.
  expect(textContent(root)).toContain('No layers yet')
  expect(textContent(root)).toContain('Add text or a picture.')
  expect(button('Add text')).toBeTruthy()

  // Populate Page 2 with back + front top-level layers and a nested child.
  const page2 = graph.addPage('Page 2')
  const back = graph.createNode('RECTANGLE', page2.id, { name: 'Back rect', width: 100, height: 100 })
  const front = graph.createNode('FRAME', page2.id, { name: 'Front card', width: 200, height: 150 })
  const child = graph.createNode('TEXT', front.id, { name: 'Nested title', text: 'Hi' })
  await nextTick()

  // Switch page via the Pages panel button.
  click(button('Page 2'))
  await vi.waitFor(() => expect(editor.state.currentPageId).toBe(page2.id), { timeout: 10_000 })
  await nextTick()

  // Frontmost layer appears before back layer.
  const layerNames = () => findAll(root, (n) => n.class === 'layer-name truncate').map((n) => textContent(n))
  expect(layerNames()).toEqual(['Front card', 'Back rect'])

  // Expand Front card and select nested child.
  click(button('Expand Front card'))
  await nextTick()
  expect(layerNames()).toEqual(['Front card', 'Nested title', 'Back rect'])

  const childSelect = findAll(root, (n) => n.tag === 'button' && n.title === 'Nested title')[0]
  click(childSelect, { metaKey: false, ctrlKey: false, shiftKey: false })
  await nextTick()
  expect([...editor.state.selectedIds]).toEqual([child.id])

  // Toggle visibility and lock on the nested layer.
  click(button('Hide Nested title'))
  click(button('Lock Nested title'))
  await nextTick()
  expect(graph.getNode(child.id)?.visible).toBe(false)
  expect(graph.getNode(child.id)?.locked).toBe(true)

  // Bottom toolbar order and Shape -> RECTANGLE / Pen / Scale tool mapping.
  const toolLabels = findAll(root, (n) => n.tag === 'button' && String(n.class ?? '').split(' ').includes('designer-tool')).map((n) => textContent(n).trim())
  expect(toolLabels.slice(0, 7)).toEqual(['Move', 'Hand', 'Scale', 'Frame', 'Shape', 'Pen', 'Text'])
  expect(toolLabels).toContain('Ellipse')
  expect(toolLabels).toContain('Line')

  click(button('Shape'))
  await nextTick()
  expect(editor.state.activeTool).toBe('RECTANGLE')
  expect(button('Shape')?.['aria-pressed']).toBe(true)

  click(button('Pen'))
  await nextTick()
  expect(editor.state.activeTool).toBe('PEN')
  expect(button('Pen')?.['aria-pressed']).toBe(true)

  click(button('Scale'))
  await nextTick()
  expect(editor.state.activeTool).toBe('SCALE')

  // Unused variable check guard.
  expect(back.parentId).toBe(page2.id)
  expect(page.id).not.toBe(page2.id)
})

test('Properties edits size, constraints, booleans, components/variants with undo and returns focus on medium overlay close', async () => {
  const { root, editor, graph, page, win, button, click } = mountEditor(1280, 900, { [VIEW_STORAGE_KEY]: 'designer' })
  await nextTick()

  const frame = graph.createNode('FRAME', page.id, { name: 'Card', x: 0, y: 0, width: 200, height: 120 })
  const a = graph.createNode('RECTANGLE', frame.id, { name: 'Button/Primary', x: 10, y: 10, width: 60, height: 40 })
  const b = graph.createNode('RECTANGLE', frame.id, { name: 'Button/Secondary', x: 40, y: 20, width: 60, height: 40 })

  // Editable Width with named undo and inline error for invalid values.
  editor.select([frame.id])
  await nextTick()
  const widthInput = findAll(root, (n) => n.tag === 'input' && n.class === 'number-input')[0]!
  ;(widthInput.onChange as (e: { target: { value: string } }) => void)({ target: { value: '0' } })
  await nextTick()
  expect(textContent(root)).toContain('at least 1 px')
  expect(graph.getNode(frame.id)?.width).toBe(200)
  ;(widthInput.onChange as (e: { target: { value: string } }) => void)({ target: { value: '360' } })
  await nextTick()
  expect(graph.getNode(frame.id)?.width).toBe(360)
  expect(editor.undo.peekUndo()?.label).toBe('Resize width')
  editor.undoAction()
  expect(graph.getNode(frame.id)?.width).toBe(200)

  // Wrap in auto layout + undo.
  editor.select([a.id, b.id])
  await nextTick()
  click(button('Wrap in auto layout'))
  await nextTick()
  expect(['HORIZONTAL', 'VERTICAL']).toContain(editor.getSelectedNode()?.layoutMode)
  expect(graph.getNode(a.id)?.parentId).toBe(editor.getSelectedNode()?.id)
  editor.undoAction()
  expect(graph.getNode(a.id)?.parentId).toBe(frame.id)

  // Constraints by axis.
  editor.select([a.id])
  await nextTick()
  const horizontalSelect = findAll(root, (n) => n.tag === 'select' && n.class === 'prop-select')[0]!
  ;(horizontalSelect.onChange as (e: { target: { value: string } }) => void)({ target: { value: 'STRETCH' } })
  await nextTick()
  expect(graph.getNode(a.id)?.horizontalConstraint).toBe('STRETCH')
  editor.undoAction()
  expect(graph.getNode(a.id)?.horizontalConstraint).toBe('MIN')

  // Boolean Union + undo.
  editor.select([a.id, b.id])
  await nextTick()
  click(button('Union'))
  await nextTick()
  expect(editor.getSelectedNode()?.type).toBe('BOOLEAN_OPERATION')
  editor.undoAction()
  expect(graph.getNode(a.id)).toBeTruthy()
  expect(graph.getNode(b.id)).toBeTruthy()

  // Create component + Combine as variants + Variant choice on instance.
  editor.select([a.id]); await nextTick(); click(button('Create component')); const c1 = editor.getSelectedNode()!
  editor.select([b.id]); await nextTick(); click(button('Create component')); const c2 = editor.getSelectedNode()!
  editor.select([c1.id, c2.id]); await nextTick(); click(button('Combine as variants')); await nextTick()
  expect(editor.getSelectedNode()?.type).toBe('COMPONENT_SET')

  editor.select([c1.id]); await nextTick(); click(button('Create instance')); await nextTick()
  const instance = editor.getSelectedNode()!
  expect(instance.type).toBe('INSTANCE')
  const variantSelect = findAll(root, (n) => n.tag === 'select' && n.class === 'prop-select').at(-1)!
  ;(variantSelect.onChange as (e: { target: { value: string } }) => void)({ target: { value: 'Secondary' } })
  await nextTick()
  expect(graph.getNode(instance.id)?.componentId).toBe(c2.id)

  // Medium width (900-1279): Properties pins to toolbar, opens as overlay, and returns focus on close.
  win.dispatchResize(1024, 900)
  await nextTick()
  expect(findAll(root, (n) => n.id === 'designer-properties')).toHaveLength(0)
  const pin = button('Properties')!
  click(pin)
  await nextTick()
  expect(findAll(root, (n) => n.id === 'designer-properties')).toHaveLength(1)
  click(button('Close Properties'))
  await nextTick()
  expect(findAll(root, (n) => n.id === 'designer-properties')).toHaveLength(0)
  expect(pin.focus).toHaveBeenCalledTimes(1)
})

test('Designer bypasses Easy canvas tap-to-edit while Easy still activates it', async () => {
  const { root, editor, graph, page, button, click } = mountEditor()
  const text = graph.createNode('TEXT', page.id, { name: 'Title', x: 0, y: 0, width: 200, height: 40, text: 'Tap me' })
  vi.spyOn(editor, 'hitTestAtPoint').mockReturnValue(text)
  const stage = findAll(root, (n) => n.class === 'canvas-stage')[0]!
  const tap = () => {
    ;(stage.__ev_mousedown as (e: Partial<MouseEvent>) => void)({ button: 0, clientX: 10, clientY: 10 })
    ;(stage.__ev_mouseup as (e: Partial<MouseEvent>) => void)({ button: 0, clientX: 10, clientY: 10 })
  }

  // Easy tap enters text editing.
  await nextTick()
  tap()
  await nextTick()
  expect(editor.state.editingTextId).toBe(text.id)

  // Switch to Designer, finish editing, clear selection, and tap again -> Easy tap does nothing.
  editor.commitTextEdit()
  editor.clearSelection()
  click(button('Designer'))
  await nextTick()

  const startEditSpy = vi.spyOn(editor, 'startTextEditing')
  tap()
  await nextTick()
  expect(startEditSpy).not.toHaveBeenCalled()
  expect(editor.state.editingTextId).toBeNull()
})

const DESIGNER = { [VIEW_STORAGE_KEY]: 'designer' }
const box = (name: string, x = 0) => ({ name, x, y: 0, width: 40, height: 40 })
const key = (id: string) => harness.keys!.shortcuts.find((shortcut) => shortcut.id === id)!.run()
const shows = (editor: Editor, page: string) => vi.waitFor(() => expect(editor.state.currentPageId).toBe(page), { timeout: 10_000 })
const enter = (node: Node | undefined, value: string) => (node!.onChange as (e: { target: { value: string } }) => void)({ target: { value } })

test('the empty Designer hosts stay hidden in Easy view', () => {
  const css = readFileSync(join(import.meta.dirname, 'designer.css'), 'utf8')
  // An id selector outranks the rule that hides the hosts, so none may set display on its own.
  expect(css).not.toMatch(/^#designer-(left|toolbar)\s*\{[^}]*display/m)
  expect(css).toContain('.editor-main[data-view="easy"] .designer-host { display: none; }')
})

test('changing page ends the open path and text edit on the page they were made on', async () => {
  const { editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const page2 = graph.addPage('Page 2')
  const text = graph.createNode('TEXT', page.id, { ...box('Title'), text: 'Hi' })
  await nextTick()
  const open = async (name: string, id: string) => {
    click(button(name))
    await shows(editor, id)
  }

  editor.setTool('PEN'); editor.penAddVertex(0, 0); editor.penAddVertex(40, 40)
  await open('Page 2', page2.id)
  expect(editor.state.penState).toBeNull()
  expect(graph.getChildren(page.id).map((node) => node.type)).toContain('VECTOR')
  expect(graph.getChildren(page2.id)).toEqual([])

  await open('Page 1', page.id)
  editor.select([text.id]); editor.startTextEditing(text.id)
  await open('Page 2', page2.id)
  expect(editor.state.editingTextId).toBeNull()

  // Page Down does the same, and a stroke whose mouse is still down stays where it was drawn.
  await open('Page 1', page.id)
  editor.setTool('PENCIL'); editor.pencilBegin(0, 0); editor.pencilAddPoint(20, 30); editor.pencilAddPoint(60, 10)
  const cancelled = vi.fn()
  editor.onEditorEvent('gesture:cancelled', cancelled)
  key('page-after')
  await shows(editor, page2.id)
  expect(cancelled).toHaveBeenCalledOnce()
  expect(editor.state.pencilState).toBeNull()
  expect(graph.getChildren(page.id).filter((node) => node.type === 'VECTOR')).toHaveLength(2)
  expect(graph.getChildren(page2.id)).toEqual([])
  key('page-after')
  key('page-before')
  await shows(editor, page.id)
})

test('what is started while the next page loads ends on the page it was started on', async () => {
  const { editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const page2 = graph.addPage('Page 2')
  await nextTick()
  const loading = Promise.withResolvers<void>()
  const prepare = editor.preparePage
  vi.spyOn(editor, 'preparePage').mockImplementationOnce(async (...asked) => {
    const ready = await prepare(...asked)
    await loading.promise
    return ready
  })
  click(button('Page 2'))
  editor.setTool('PEN'); editor.penAddVertex(0, 0); editor.penAddVertex(40, 40)
  loading.resolve()
  await shows(editor, page2.id)
  expect(editor.state.penState).toBeNull()
  expect(graph.getChildren(page.id).map((node) => node.type)).toEqual(['VECTOR'])
  expect(graph.getChildren(page2.id)).toEqual([])
})

test('Undo and Redo show the page their step was made on', async () => {
  const { editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  const page2 = graph.addPage('Page 2')
  editor.setTool('PEN'); editor.penAddVertex(0, 0); editor.penAddVertex(40, 40); editor.penCommit(false)
  const nextPage = async () => { key('page-after'); await shows(editor, page2.id) }
  await nextPage()
  editor.undoAction()
  // The path is open again, on the page it belongs to.
  expect(editor.state.currentPageId).toBe(page.id)
  expect(editor.state.penState).not.toBeNull()
  await nextPage()
  const made = editor.createShape('RECTANGLE', 0, 0, 10, 10)
  expect(graph.getNode(made)?.parentId).toBe(page2.id)
  key('page-before')
  await shows(editor, page.id)
  editor.undoAction()
  expect(editor.state.currentPageId).toBe(page2.id)
  key('page-before')
  await shows(editor, page.id)
  editor.redoAction()
  expect(editor.state.currentPageId).toBe(page2.id)
})

test('a page that can’t be shown says so, whichever way it was asked for, and Retry shows it', async () => {
  const { root, editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const page2 = graph.addPage('Page 2')
  await nextTick()
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const alerts = () => findAll(root, (n) => n.role === 'alert').map(textContent)
  for (const ask of [() => click(button('Page 2')), () => key('page-after')]) {
    log.mockClear()
    vi.spyOn(editor, 'preparePage').mockRejectedValueOnce(new Error('nope'))
    ask()
    await vi.waitFor(() => expect(log).toHaveBeenCalledOnce(), { timeout: 10_000 })
    await nextTick()
    expect(alerts().join()).toContain('Couldn’t show that page.')
    expect(editor.state.currentPageId).toBe(page.id)
  }
  click(button('Retry'))
  await shows(editor, page2.id)
  await nextTick()
  expect(alerts()).toEqual([])
})

test('Add page is one Undo step', async () => {
  const { editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  await nextTick()
  click(button('Add page'))
  await vi.waitFor(() => expect(editor.state.currentPageId).not.toBe(page.id), { timeout: 10_000 })
  expect(editor.undo.peekUndo()?.label).toBe('Add page')
  editor.undoAction()
  expect(graph.getPages()).toHaveLength(1)
  await vi.waitFor(() => expect(editor.state.currentPageId).toBe(page.id), { timeout: 10_000 })
})

test('a failed page action is announced beside the pages, with Properties folded', async () => {
  const { root, graph, button, click } = mountEditor(1024, 900, DESIGNER)
  await nextTick()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(graph, 'addPage').mockImplementation(() => { throw new Error('nope') })
  click(button('Add page'))
  await nextTick()
  expect(findAll(root, (n) => n.role === 'alert').map(textContent)).toEqual(['Couldn’t add a page. Try again.'])
})

test('a typed size moves constrained children, as one Undo step', async () => {
  const { root, editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  const frame = graph.createNode('FRAME', page.id, { name: 'Card', x: 0, y: 0, width: 200, height: 120 })
  const child = graph.createNode('RECTANGLE', frame.id, { ...box('Pinned', 140), horizontalConstraint: 'MAX' })
  editor.select([frame.id])
  await nextTick()
  enter(findAll(root, (n) => n.class === 'number-input')[0], '300')
  expect(graph.getNode(frame.id)?.width).toBe(300)
  expect(graph.getNode(child.id)?.x).toBe(240)
  expect(editor.undo.peekUndo()?.label).toBe('Resize width')
  editor.undoAction()
  expect(graph.getNode(frame.id)?.width).toBe(200)
  expect(graph.getNode(child.id)?.x).toBe(140)
})

test('a size or opacity set by hand leaves the variable it followed, in the same Undo step', async () => {
  const { root, editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  const brand = graph.createCollection('Brand')
  const layer = graph.createNode('RECTANGLE', page.id, box('Box'))
  for (const [path, value] of [['width', 40], ['opacity', 50]] as const) {
    editor.bindVariable(layer.id, path, graph.createVariable(path, 'FLOAT', brand.id, value).id)
  }
  const bound = structuredClone({ width: layer.width, opacity: layer.opacity, boundVariables: layer.boundVariables })
  expect(Object.keys(bound.boundVariables)).toEqual(['width', 'opacity'])
  editor.select([layer.id])
  await nextTick()
  enter(findAll(root, (n) => n.class === 'number-input')[0], '80')
  enter(findAll(root, (n) => n['aria-label'] === 'Opacity')[0], '90')
  expect(layer).toMatchObject({ width: 80, opacity: 0.9, boundVariables: {} })
  expect(layer.boundVariables).toEqual({})
  editor.undoAction(); editor.undoAction()
  expect(layer).toMatchObject(bound)
})

test('Combine as variants undoes in one step, names included', async () => {
  const { editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const a = graph.createNode('COMPONENT', page.id, box('Button/Primary'))
  const b = graph.createNode('COMPONENT', page.id, box('Button/Secondary', 60))
  editor.select([a.id, b.id])
  await nextTick()
  click(button('Combine as variants'))
  expect(editor.getSelectedNode()?.type).toBe('COMPONENT_SET')
  editor.undoAction()
  expect(graph.getChildren(page.id).map((node) => node.name)).toEqual(['Button/Primary', 'Button/Secondary'])
})

test.each(['the button', 'its shortcut'])('ordinarily named components combined by %s make a variant property that Add variant extends', async (way) => {
  const { editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const a = graph.createNode('COMPONENT', page.id, box('Rectangle 1'))
  const b = graph.createNode('COMPONENT', page.id, box('Rectangle 2', 60))
  editor.select([a.id, b.id])
  await nextTick()
  if (way === 'the button') click(button('Combine as variants'))
  else expect(key('combine-variants')).not.toBe(false)
  await nextTick()
  const set = editor.getSelectedNode()!
  expect(set.name).toBe('Rectangle 1')
  expect(set.componentPropertyDefinitions[0]?.variantOptions).toEqual(['Rectangle 1', 'Rectangle 2'])
  click(button('Add variant'))
  expect(graph.getChildren(set.id)).toHaveLength(3)
  editor.undoAction(); editor.undoAction()
  expect(graph.getChildren(page.id).map((node) => node.name)).toEqual(['Rectangle 1', 'Rectangle 2'])
})

test('commands the engine would decline for layers in different parents are not offered', async () => {
  const { editor, graph, page, button } = mountEditor(1280, 900, DESIGNER)
  const frame = graph.createNode('FRAME', page.id, box('Card'))
  const inside = graph.createNode('RECTANGLE', frame.id, box('Inside'))
  const outside = graph.createNode('RECTANGLE', page.id, box('Outside', 60))
  editor.select([inside.id, outside.id])
  await nextTick()
  expect(button('Wrap in auto layout')?.disabled).toBe(true)
  expect(button('Wrap in auto layout')?.['aria-description']).toBeTruthy()
  expect(button('Create component')).toBeUndefined()
  expect(button('Union')).toBeUndefined()
  const component = graph.createNode('COMPONENT', page.id, box('Made', 120))
  graph.createNode('RECTANGLE', component.id, box('Part'))
  editor.select([component.id])
  await nextTick()
  expect(button('Create component')).toBeUndefined()
  expect(key('combine-variants')).toBe(false)

  // The parts of an instance keep their places.
  const instance = graph.createInstance(component.id, page.id)!
  editor.select([graph.getChildren(instance.id)[0]!.id])
  await nextTick()
  expect(button('Wrap in auto layout')?.disabled).toBe(true)
  expect(button('Create component')).toBeUndefined()
})

test('a layer locked while it is selected can’t be changed until it is unlocked', async () => {
  const { root, editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const [a, b] = ['One', 'Two'].map((name, index) => graph.createNode('RECTANGLE', page.id, box(name, index * 60)))
  editor.select([a!.id, b!.id])
  await nextTick()
  const off = () => [
    findAll(root, (n) => n.tag === 'fieldset')[0]!.disabled,
    ...['Blend mode', 'Opacity'].map((label) => findAll(root, (n) => n['aria-label'] === label)[0]!.disabled),
  ]
  expect(off()).toEqual([false, false, false])
  click(button('Lock One'))
  await nextTick()
  expect(off()).toEqual([true, true, true])
  expect(textContent(root)).toContain('Unlock them in Layers')
  click(button('Unlock One'))
  await nextTick()
  expect(off()).toEqual([false, false, false])
})

test('choosing, hiding or locking a layer in Layers ends the text being typed', async () => {
  const { root, editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const text = graph.createNode('TEXT', page.id, { ...box('Title'), text: 'Hi' })
  const other = graph.createNode('RECTANGLE', page.id, box('Panel', 60))
  await nextTick()
  const pressed = { metaKey: false, ctrlKey: false, shiftKey: false }
  for (const act of [() => click(findAll(root, (n) => n.title === 'Panel')[0], pressed), () => click(button('Hide Panel')), () => click(button('Lock Panel'))]) {
    editor.select([text.id]); editor.startTextEditing(text.id)
    await nextTick()
    act()
    await nextTick()
    expect(editor.state.editingTextId).toBeNull()
    expect(button('Done')).toBeUndefined()
  }
  expect(graph.getNode(other.id)).toMatchObject({ visible: false, locked: true })
})

test('a refused change in Properties or Layers says so', async () => {
  const { root, editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const frame = graph.createNode('FRAME', page.id, { ...box('Card'), width: 200 })
  editor.select([graph.createNode('RECTANGLE', frame.id, box('Pinned')).id])
  await nextTick()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const refuse = () => { throw new Error('nope') }
  const alert = () => findAll(root, (n) => n.role === 'alert').map(textContent)
  vi.spyOn(editor, 'updateNodeWithUndo').mockImplementation(refuse)
  enter(findAll(root, (n) => n.tag === 'select' && n.class === 'prop-select')[0], 'MAX')
  await nextTick()
  expect(alert()).toEqual(['Couldn’t change that constraint.'])
  vi.spyOn(editor, 'toggleNodeLock').mockImplementation(refuse)
  click(button('Lock Card'))
  await nextTick()
  expect(alert()).toEqual(['Couldn’t lock or unlock that layer.'])
})

test('the toolbar lists the engine tools that work on the canvas, without Comment', async () => {
  const { editor, button, click } = mountEditor(1280, 900, DESIGNER)
  await nextTick()
  expect(button('Comment')).toBeUndefined()
  for (const [label, tool] of [['Spec', 'SPEC'], ['Sticky note', 'STICKY'], ['Shape with text', 'SHAPE_WITH_TEXT'], ['Connector', 'CONNECTOR']]) {
    click(button(label!))
    expect(editor.state.activeTool).toBe(tool)
  }
})

test('switching to Designer ends the text being typed in Easy', async () => {
  const { editor, graph, page, button, click } = mountEditor()
  const text = graph.createNode('TEXT', page.id, { ...box('Title'), text: 'Hi' })
  await nextTick()
  editor.select([text.id]); editor.startTextEditing(text.id)
  click(button('Designer'))
  await nextTick()
  expect(editor.state.editingTextId).toBeNull()
})

test.each([['switching', 1280], ['narrowing', 700]] as const)('%s to Easy ends Designer’s tool and open path', async (how, width) => {
  const { editor, win, button, click } = mountEditor(1280, 900, DESIGNER)
  await nextTick()
  editor.setTool('PEN'); editor.penAddVertex(0, 0); editor.penAddVertex(40, 40)
  if (how === 'switching') click(button('Easy'))
  else win.dispatchResize(width, 900)
  await nextTick()
  expect(editor.state.penState).toBeNull()
  expect(editor.state.activeTool).toBe('SELECT')
})

test('arrow keys nudge only from the canvas or the page body', async () => {
  mountEditor(1280, 900, DESIGNER)
  await nextTick()
  const ignores = (tagName: string) => harness.keys!.ignore({ key: 'ArrowLeft', target: { tagName, closest: () => null } } as unknown as KeyboardEvent)
  expect(ignores('BUTTON')).toBe(true)
  expect(ignores('DIV')).toBe(true)
  expect(ignores('CANVAS')).toBe(false)
  expect(ignores('BODY')).toBe(false)
})

test('the layer list scrolls inside the dock, whatever wraps it', () => {
  const css = readFileSync(join(import.meta.dirname, 'designer.css'), 'utf8')
  expect(css).toMatch(/\.layers-section > :not\(\.panel-header, \.inline-error\) \{[^}]*flex: 1;[^}]*min-height: var\(--space-0\)/)
})

test('an Easy panel stays open across a view change and a reload, and stays closed once closed', async () => {
  const first = mountEditor(1280, 900)
  await nextTick()
  const panel = (root: Node) => findAll(root, (n) => n.class === 'easy-panel')
  first.click(first.button('Uploads'))
  await nextTick()
  first.click(first.button('Designer')); await nextTick()
  first.click(first.button('Easy')); await nextTick()
  expect(panel(first.root)).toHaveLength(1)
  const reloaded = mountEditor(1280, 900, Object.fromEntries(first.storage.data))
  await nextTick()
  expect(panel(reloaded.root)).toHaveLength(1)
  reloaded.click(reloaded.button('Close Uploads panel'))
  await nextTick()
  expect(panel(reloaded.root)).toHaveLength(0)
  const again = mountEditor(1280, 900, Object.fromEntries(reloaded.storage.data))
  await nextTick()
  expect(panel(again.root)).toHaveLength(0)
})

test('layer rows draw the layer, mark masks, and blend and opacity change the selection', async () => {
  const watched = new Map<string, Parameters<LayerThumbnails['watch']>[1]>()
  vi.spyOn(LayerThumbnails.prototype, 'watch').mockImplementation((request, listener) => { watched.set(request.nodeId, listener); return () => {} })
  vi.stubGlobal('ImageData', class { constructor(readonly data: Uint8ClampedArray) {} })
  const { root, editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  const mask = graph.createNode('RECTANGLE', page.id, { ...box('Cut'), isMask: true })
  await nextTick()
  expect(findAll(root, (n) => n['aria-label'] === 'Mask')).toHaveLength(1)

  const canvas = findAll(root, (n) => n.tag === 'canvas')[0]!
  const putImageData = vi.fn()
  canvas.getContext = () => ({ putImageData })
  watched.get(mask.id)!({ pixels: { data: new Uint8Array(4), width: 1, height: 1 } } as unknown as Parameters<Parameters<LayerThumbnails['watch']>[1]>[0])
  expect(putImageData).toHaveBeenCalledTimes(1)

  editor.select([mask.id])
  await nextTick()
  enter(findAll(root, (n) => n['aria-label'] === 'Opacity')[0], '40')
  expect(graph.getNode(mask.id)?.opacity).toBe(0.4)
  enter(findAll(root, (n) => n['aria-label'] === 'Blend mode')[0], 'MULTIPLY')
  expect(graph.getNode(mask.id)?.blendMode).toBe('MULTIPLY')
  await nextTick()
  const offered = findAll(findAll(root, (n) => n['aria-label'] === 'Blend mode')[0]!, (n) => n.tag === 'option').map(textContent)
  expect(offered.slice(0, 2)).toEqual(['Pass through', 'Normal'])
  enter(findAll(root, (n) => n['aria-label'] === 'Blend mode')[0], 'PASS_THROUGH')
  editor.undoAction(); editor.undoAction(); editor.undoAction()
  expect(graph.getNode(mask.id)).toMatchObject({ opacity: 1, blendMode: 'PASS_THROUGH' })
})

test('components whose names end alike become variants that can be told apart', async () => {
  const { editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const made = ['Button/Default', 'Badge/Default'].map((name, index) => graph.createNode('COMPONENT', page.id, box(name, index * 60)).id)
  editor.select(made)
  await nextTick()
  click(button('Combine as variants'))
  expect(editor.getSelectedNode()!.componentPropertyDefinitions[0]?.variantOptions).toEqual(['Button Default', 'Badge Default'])
})

test('a connector waiting for its second click ends with the page it was begun on', async () => {
  const { editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const page2 = graph.addPage('Page 2')
  await nextTick()
  const press = (x: number, y: number) => { editor.connectorBegin(x, y); editor.connectorRelease(x, y, false) }
  click(button('Connector'))
  press(0, 0)
  editor.connectorHover(80, 40)
  key('page-after'); await shows(editor, page2.id)
  press(20, 20)
  expect(graph.getChildren(page.id)).toEqual([])
  expect(editor.undo.canUndo).toBe(false)
  press(90, 90)
  expect(graph.getChildren(page2.id).map((node) => node.type)).toEqual(['CONNECTOR'])
  expect(graph.getChildren(page.id)).toEqual([])
})

test('each size field keeps its own error', async () => {
  const { root, editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  editor.select([graph.createNode('RECTANGLE', page.id, box('Box')).id])
  await nextTick()
  const fields = () => findAll(root, (n) => n.class === 'number-input')
  const invalid = () => fields().map((field) => field['aria-invalid'])
  enter(fields()[0], '0')
  await nextTick()
  expect(invalid()).toEqual([true, false])
  enter(fields()[1], '80')
  await nextTick()
  expect(invalid()).toEqual([true, false])
})

const type = (editor: Editor, text: SceneNode, words: string) => {
  editor.textEditor!.selectAll()
  editor.textEditor!.insert(words, text)
  editor.updateTextEditNode(text.id, { text: editor.textEditor!.state!.text })
}

test('a tool picked in the toolbar first ends what is being typed or drawn; the pen again lets its path go on', async () => {
  const { editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const text = graph.createNode('TEXT', page.id, { ...box('Title'), text: 'Hi' })
  await nextTick()
  editor.select([text.id]); editor.startTextEditing(text.id)
  click(button('Shape'))
  expect(editor.state.editingTextId).toBeNull()
  expect(editor.textEditor!.isActive).toBe(false)
  expect(editor.state.activeTool).toBe('RECTANGLE')

  click(button('Pen'))
  editor.penAddVertex(0, 0); editor.penAddVertex(40, 40)
  click(button('Pen'))
  expect(editor.state.penState?.vertices).toHaveLength(2)
  click(button('Move'))
  expect(editor.state.penState).toBeNull()

  click(button('Pencil'))
  editor.pencilBegin(100, 0); editor.pencilAddPoint(120, 30); editor.pencilAddPoint(160, 10)
  click(button('Hand'))
  expect(editor.state.pencilState).toBeNull()
  expect(graph.getChildren(page.id).filter((node) => node.type === 'VECTOR')).toHaveLength(2)
})

test('a tool isn’t taken up while the path being edited can’t be kept, and the toolbar says so with both docks folded', async () => {
  const { root, editor, button, click } = mountEditor(1024, 900, DESIGNER)
  await nextTick()
  click(button('Hide Pages and Layers'))
  editor.setTool('PEN'); editor.penAddVertex(0, 0); editor.penAddVertex(40, 40); editor.penAddVertex(80, 0); editor.penCommit(false)
  editor.setTool('SELECT')
  editor.enterNodeEditMode(editor.getSelectedNode()!.id)
  editor.nodeEditSelectVertex(0, false); editor.nodeEditDeleteSelected()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(editor, 'commitNodeEditChanges').mockImplementation(() => {})
  await nextTick()
  click(button('Shape'))
  await nextTick()
  expect(editor.state.activeTool).toBe('SELECT')
  expect(editor.state.nodeEditState?.vertices).toHaveLength(2)
  expect(findAll(root, (n) => n.role === 'alert').map(textContent)).toEqual(['Couldn’t switch tools.'])
})

test.each([['Designer', DESIGNER, 'RECTANGLE'], ['Easy', undefined, 'TEXT']] as const)('opening a text in %s view takes up Move, so that the next click in it places the caret', async (_, view, tool) => {
  const { editor, graph, page, button, click } = mountEditor(1280, 900, view)
  const text = graph.createNode('TEXT', page.id, { ...box('Title'), text: 'Hi' })
  await nextTick()
  editor.setTool(tool); editor.select([text.id])
  await nextTick()
  click(button('Edit text'))
  expect(editor.state).toMatchObject({ editingTextId: text.id, activeTool: 'SELECT' })

  editor.commitTextEdit(); editor.setTool(tool)
  // Enter goes on to the engine, which starts the typing.
  expect(key('open-layer')).toBe(false)
  expect(editor.state.activeTool).toBe('SELECT')
})

test('Edit text keeps the path the pen has drawn meanwhile, and types in the text', async () => {
  const { editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const text = graph.createNode('TEXT', page.id, { ...box('Title'), text: 'Hi' })
  editor.select([text.id])
  await nextTick()
  editor.setTool('PEN'); editor.penAddVertex(0, 0); editor.penAddVertex(40, 40)
  click(button('Edit text'))
  expect(editor.state).toMatchObject({ editingTextId: text.id, penState: null })
  expect([...editor.state.selectedIds]).toEqual([text.id])
  expect(graph.getChildren(page.id).map((node) => node.type)).toEqual(['TEXT', 'VECTOR'])
})

test('another tool, or the hand that Space holds, taken up during a Pencil stroke keeps the stroke, and Undo’s and Redo’s keys drop the first one', async () => {
  const { editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  await nextTick()
  const strokes = () => graph.getChildren(page.id).length
  const draw = () => { editor.setTool('PENCIL'); editor.pencilBegin(0, 0); editor.pencilAddPoint(20, 30); editor.pencilAddPoint(60, 10) }
  const drop = harness.keys!.shortcuts.find(({ id }) => id === 'drop-stroke') as unknown as { keys: string[] }
  expect(drop.keys).toEqual(['Mod+Z', 'Mod+Shift+Z', 'Mod+Y'])
  expect(key('drop-stroke')).toBe(false)
  draw()
  expect(editor.undo.canUndo).toBe(false)
  expect(key('drop-stroke')).not.toBe(false)
  expect(editor.state.pencilState).toBeNull()
  expect(strokes()).toBe(0)

  draw(); editor.setTool('RECTANGLE')
  expect(editor.state).toMatchObject({ pencilState: null, activeTool: 'RECTANGLE' })
  expect(strokes()).toBe(1)
  draw(); editor.setTool('HAND', { held: true })
  expect(editor.state).toMatchObject({ pencilState: null, activeTool: 'HAND' })
  expect(strokes()).toBe(2)
  editor.setTool('PEN'); editor.penAddVertex(0, 0); editor.penAddVertex(40, 40); editor.setTool('HAND', { held: true })
  expect(editor.state.penState?.vertices).toHaveLength(2)
})

/** Three points, 80 px wide and 40 high, and open for editing. */
function openPath(editor: Editor) {
  editor.setTool('PEN'); editor.penAddVertex(0, 0); editor.penAddVertex(40, 40); editor.penAddVertex(80, 0); editor.penCommit(false)
  const [id] = editor.state.selectedIds
  editor.enterNodeEditMode(id!)
  return id!
}

test('what Properties and Layers set ends the path being edited first, which would write its old size over it', async () => {
  const { root, editor, graph } = mountEditor(1280, 900, DESIGNER)
  const id = openPath(editor)
  await nextTick()
  enter(findAll(root, (n) => n.class === 'number-input')[0], '160')
  expect(editor.state.nodeEditState).toBeNull()
  expect(graph.getNode(id)).toMatchObject({ width: 160, height: 40 })
  editor.enterNodeEditMode(id)
  editor.state.nodeEditState!.vertices[1]!.y += 20 // as a drag of the middle point does
  editor.exitNodeEditMode(true)
  expect(graph.getNode(id)).toMatchObject({ width: 160, height: 60 })

  editor.enterNodeEditMode(id)
  enter(findAll(root, (n) => n['aria-label'] === 'Opacity')[0], '50')
  expect(editor.state.nodeEditState).toBeNull()
  expect(graph.getNode(id)?.opacity).toBe(0.5)
})

test('a key that changes the layer of an open path ends the path first, and the arrows leave that layer in its place', async () => {
  const { editor } = mountEditor(1280, 900, DESIGNER)
  await nextTick()
  const arrow = { key: 'ArrowLeft', target: { tagName: 'CANVAS', closest: () => null } } as unknown as KeyboardEvent
  openPath(editor)
  expect(harness.keys!.ignore(arrow)).toBe(true)
  const { keys } = harness.keys!.shortcuts.find(({ id }) => id === 'leave-path') as unknown as { keys: string[] }
  expect(keys).toEqual(expect.arrayContaining(['Shift+H', 'Mod+G', 'Shift+A']))
  for (const own of ['Backspace', 'Delete', 'Alt+Delete', '5']) expect(keys).not.toContain(own)
  // Then the engine runs its command.
  expect(key('leave-path')).toBe(false)
  expect(editor.state.nodeEditState).toBeNull()
  expect(harness.keys!.ignore(arrow)).toBe(false)
})

test('a key pressed right after a nudge is an Undo step of its own after it', async () => {
  const { win, editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  const panel = graph.createNode('RECTANGLE', page.id, box('Panel', 300))
  editor.select([panel.id])
  await nextTick()
  // Shift and an arrow go on with the nudge.
  editor.nudgeSelected(1, 0); win.press('keydown', 'Shift'); win.press('keydown', 'ArrowRight'); editor.nudgeSelected(10, 0)
  win.press('keydown', 'g'); editor.groupSelected()
  editor.undoAction()
  expect(panel).toMatchObject({ x: 311, parentId: page.id })
  editor.undoAction()
  expect(panel.x).toBe(300)
})

test.each([['keydown', 'Tab'], ['pointerdown', undefined]] as const)('a layer picked by %s %s right after a nudge moves in an Undo step of its own', async (type, pressed) => {
  const { win, editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  const [one, two] = [0, 100].map(x => graph.createNode('RECTANGLE', page.id, box('Panel', x)))
  await nextTick()
  editor.select([one!.id]); editor.nudgeSelected(1, 0)
  win.press(type, pressed)
  editor.select([two!.id]); editor.nudgeSelected(1, 0)
  expect([one!.x, two!.x]).toEqual([1, 101])
  editor.undoAction()
  expect([one!.x, two!.x]).toEqual([1, 100])
  editor.undoAction()
  expect([one!.x, two!.x]).toEqual([0, 100])
})

test('a path opened right after a nudge closes before Undo takes the nudge back', async () => {
  const { win, editor, graph } = mountEditor(1280, 900, DESIGNER)
  const id = openPath(editor)
  editor.exitNodeEditMode(true)
  await nextTick()
  editor.nudgeSelected(10, 0)
  win.press('keydown', 'Enter')
  expect(key('open-layer')).toBe(false) // the engine then opens the path
  editor.enterNodeEditMode(id)
  editor.undoAction()
  expect(editor.state.nodeEditState).toBeNull()
  expect(graph.getNode(id)?.x).toBe(10)
  editor.undoAction()
  expect(graph.getNode(id)?.x).toBe(0)
})

test.each([
  ['a size', (root: Node) => enter(findAll(root, (n) => n.class === 'number-input')[0], '160'), { width: 160 }],
  ['an opacity', (root: Node) => enter(findAll(root, (n) => n['aria-label'] === 'Opacity')[0], '50'), { opacity: 0.5 }],
  ['a blend mode', (root: Node) => enter(findAll(root, (n) => n['aria-label'] === 'Blend mode')[0], 'MULTIPLY'), { blendMode: 'MULTIPLY' }],
] as const)('%s set while words are typed is a step of its own after them', async (_, set, changed) => {
  const { root, editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  const text = graph.createNode('TEXT', page.id, { ...box('Title'), width: 80, text: 'Hi', textAutoResize: 'NONE' })
  const { width, opacity, blendMode } = text
  editor.select([text.id]); editor.startTextEditing(text.id); type(editor, text, 'Hello')
  await nextTick()
  set(root)
  expect(editor.state.editingTextId).toBeNull()
  expect(text).toMatchObject({ text: 'Hello', ...changed })
  editor.undoAction()
  expect(text).toMatchObject({ text: 'Hello', width, opacity, blendMode })
  editor.undoAction()
  expect(text.text).toBe('Hi')
})

test('a change made while the pen draws keeps its path, and goes to the layers shown', async () => {
  const { root, editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  const panel = graph.createNode('RECTANGLE', page.id, box('Panel'))
  editor.select([panel.id])
  await nextTick()
  editor.setTool('PEN'); editor.penAddVertex(0, 0); editor.penAddVertex(40, 40)
  enter(findAll(root, (n) => n['aria-label'] === 'Opacity')[0], '50')
  const [, path] = graph.getChildren(page.id)
  expect(path).toMatchObject({ type: 'VECTOR', opacity: 1 })
  expect(panel.opacity).toBe(0.5)
  expect([...editor.state.selectedIds]).toEqual([panel.id])
})

test('a press on the canvas first leaves the field being typed in, while what it is about is still selected', async () => {
  const { root, editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  const [title, note] = ['Title', 'Note'].map((name) => graph.createNode('RECTANGLE', page.id, box(name)))
  editor.select([title!.id])
  await nextTick()
  const width = findAll(root, (n) => n.class === 'number-input')[0]!
  const stage = findAll(root, (n) => n.class === 'canvas-stage')[0]!
  vi.stubGlobal('document', { activeElement: { matches: () => true, blur: () => enter(width, '160') } })
  ;(stage.onPointerdownCapture as () => void)()
  editor.select([note!.id]) // as the engine does on the same press
  expect(title!.width).toBe(160)
  expect(note!.width).toBe(40)
})

test('Undo of another page’s step closes the text open here before that page shows', async () => {
  const { editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const page2 = graph.addPage('Page 2')
  const panel = graph.createNode('RECTANGLE', page.id, box('Panel'))
  editor.updateNodeWithUndo(panel.id, { x: 50 }, 'Move')
  const heading = graph.createNode('TEXT', page2.id, { ...box('Title'), text: 'Hi' })
  await nextTick()
  key('page-after'); await shows(editor, page2.id)
  editor.select([heading.id]); editor.startTextEditing(heading.id)
  click(button('Undo'))
  expect(editor.state.currentPageId).toBe(page.id)
  expect(graph.getNode(panel.id)?.x).toBe(0)
  expect(editor.state.editingTextId).toBeNull()
  expect(editor.textEditor!.isActive).toBe(false)
  expect(graph.getNode(heading.id)?.text).toBe('Hi')
})

test('Undo back into a path edited on another page keeps Redo', async () => {
  const { editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  const page2 = graph.addPage('Page 2')
  await nextTick()
  editor.setTool('PEN'); editor.penAddVertex(0, 0); editor.penAddVertex(40, 40); editor.penCommit(false)
  editor.setTool('SELECT')
  editor.enterNodeEditMode(editor.getSelectedNode()!.id)
  key('page-after'); await shows(editor, page2.id)
  const made = editor.createShape('RECTANGLE', 0, 0, 10, 10)
  editor.undoAction(); editor.undoAction()
  expect(editor.state.currentPageId).toBe(page.id)
  expect(editor.state.nodeEditState).not.toBeNull()
  editor.redoAction(); editor.redoAction()
  expect(editor.state.currentPageId).toBe(page2.id)
  expect(graph.getNode(made)?.parentId).toBe(page2.id)
})

test.each(['edited', 'drawn'])('a path being %s that Undo opened again on another page is left without losing Redo', async (how) => {
  const { editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  const page2 = graph.addPage('Page 2')
  await nextTick()
  editor.setTool('PEN'); editor.penAddVertex(0, 0); editor.penAddVertex(40, 40); editor.penCommit(false)
  if (how === 'edited') editor.enterNodeEditMode(editor.getSelectedNode()!.id)
  key('page-after'); await shows(editor, page2.id)
  const made = editor.createShape('RECTANGLE', 0, 0, 10, 10)
  editor.undoAction(); editor.undoAction()
  const { nodeEditState, penState, currentPageId } = editor.state
  expect(currentPageId).toBe(page.id)
  expect(how === 'edited' ? nodeEditState : penState).toBeTruthy()

  key('page-after'); await shows(editor, page2.id)
  expect(editor.state).toMatchObject({ nodeEditState: null, penState: null })
  expect(graph.getChildren(page.id).map((node) => node.type)).toEqual(['VECTOR'])
  expect(graph.getNode(made)).toBeUndefined()
  editor.redoAction()
  expect(graph.getNode(made)?.parentId).toBe(page2.id)

  // One more point is a change of its own.
  editor.undoAction(); editor.undoAction()
  if (how === 'edited') { editor.nodeEditSelectVertex(0, false); editor.nodeEditDeleteSelected() } else editor.penAddVertex(80, 0)
  key('page-after'); await shows(editor, page2.id)
  expect(editor.undo.canRedo).toBe(false)
})

test('Undo back into a path leaves the text open beside it, whose keys the path would share', async () => {
  const { editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const heading = graph.createNode('TEXT', page.id, { ...box('Title'), text: 'Hi' })
  await nextTick()
  editor.setTool('PEN'); editor.penAddVertex(0, 0); editor.penAddVertex(40, 40); editor.penCommit(false)
  editor.select([heading.id])
  await nextTick()
  click(button('Edit text'))
  expect(editor.state.editingTextId).toBe(heading.id)
  click(button('Undo'))
  expect(editor.state.penState?.vertices).toHaveLength(2)
  expect(editor.state.editingTextId).toBeNull()
  expect(editor.textEditor!.isActive).toBe(false)
  expect(heading.text).toBe('Hi')
  expect(editor.undo.redoLabel).toBe('Draw path')
})

test.each([
  ['a tool’s key', 'edited', (editor: Editor) => editor.setTool('RECTANGLE')],
  ['Enter or Escape', 'edited', (editor: Editor) => editor.exitNodeEditMode(true)],
  ['a tool’s key', 'drawn', (editor: Editor) => editor.setTool('RECTANGLE')],
  ['Enter or Escape', 'drawn', (editor: Editor) => editor.penCommit(false)],
] as const)('%s leaves a path being %s that Undo opened again without losing Redo', async (_, how, leave) => {
  const { editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  await nextTick()
  if (how === 'edited') { openPath(editor); editor.exitNodeEditMode(true) }
  else { editor.setTool('PEN'); editor.penAddVertex(0, 0); editor.penAddVertex(40, 40); editor.penCommit(false) }
  const made = editor.createShape('RECTANGLE', 0, 0, 10, 10)
  editor.undoAction(); editor.undoAction()
  expect(how === 'edited' ? editor.state.nodeEditState : editor.state.penState).toBeTruthy()
  leave(editor)
  expect(editor.state).toMatchObject({ nodeEditState: null, penState: null })
  editor.redoAction()
  expect(graph.getNode(made)?.parentId).toBe(page.id)

  // Changed since, it is a step of its own.
  editor.undoAction(); editor.undoAction()
  if (how === 'edited') { editor.nodeEditSelectVertex(0, false); editor.nodeEditDeleteSelected() } else editor.penAddVertex(80, 0)
  leave(editor)
  expect(editor.undo.canRedo).toBe(false)
  expect(graph.getChildren(page.id).map((node) => node.type)).toEqual(['VECTOR'])
})

test.each([
  ['a tool’s key', 'new'], ['Enter', 'new'], ['another page', 'new'],
  ['a tool’s key', 'continued'], ['Enter', 'continued'], ['another page', 'continued'],
])('%s leaves a %s path open whose closing edge Undo took back', async (how, kind) => {
  const { editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  const page2 = graph.addPage('Page 2')
  await nextTick()
  const click = (x: number, y: number) => { editor.penPress({ x, y }); editor.penRelease() }
  const parts = () => graph.getChildren(page.id).map(({ vectorNetwork }) => [vectorNetwork!.segments.length, vectorNetwork!.regions.length])
  editor.setTool('PEN')
  click(0, 0); click(40, 40); click(80, 0)
  if (kind === 'continued') { editor.penCommit(false); editor.penResumeFromEndpoint(editor.getSelectedNode()!.id, 2) }
  click(0, 0)
  expect(parts()).toEqual([[3, 1]])
  editor.undoAction()
  expect(editor.state.penState).toBeTruthy()
  if (how === 'Enter') editor.penCommit(false)
  else if (how === 'a tool’s key') editor.setTool('RECTANGLE')
  else { key('page-after'); await shows(editor, page2.id) }
  expect(editor.state.penState).toBeNull()
  expect(parts()).toEqual([[2, 0]])
})

test('a path drawn on from a closed one is left by Redo as well: its closed part was there before', async () => {
  const { editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  await nextTick()
  editor.setTool('PEN')
  editor.penAddVertex(0, 0); editor.penAddVertex(40, 40); editor.penAddVertex(80, 0); editor.penCommit(true)
  editor.penResumeOnPath(editor.getSelectedNode()!.id); editor.penAddVertex(120, 0); editor.penCommit(false)
  const made = editor.createShape('RECTANGLE', 0, 0, 10, 10)
  editor.undoAction(); editor.undoAction()
  expect(editor.state.penState).toBeTruthy()
  editor.penCommit(false)
  editor.redoAction()
  expect(graph.getNode(made)?.parentId).toBe(page.id)
})

test('Undo that shows another page drops what is still being dragged on this one', async () => {
  const { editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  const page2 = graph.addPage('Page 2')
  editor.updateNodeWithUndo(graph.createNode('RECTANGLE', page.id, box('Panel')).id, { x: 50 }, 'Move')
  await nextTick()
  key('page-after'); await shows(editor, page2.id)
  const shown: string[] = []
  editor.onEditorEvent('gesture:cancelled', () => shown.push(editor.state.currentPageId))
  editor.undoAction()
  expect(shown).toEqual([page2.id])
  expect(editor.state.currentPageId).toBe(page.id)
})

test('Undo takes back what is still being made on this page before any other page’s step', async () => {
  const { editor, graph, page } = mountEditor(1280, 900, DESIGNER)
  const page2 = graph.addPage('Page 2')
  const panel = graph.createNode('RECTANGLE', page.id, box('Panel'))
  editor.updateNodeWithUndo(panel.id, { x: 50 }, 'Move')
  const heading = graph.createNode('TEXT', page2.id, { ...box('Title'), text: 'Hi' })
  await nextTick()
  key('page-after'); await shows(editor, page2.id)
  const onItsPage = () => {
    expect(editor.state.currentPageId).toBe(page2.id)
    expect(graph.getNode(panel.id)?.x).toBe(50)
  }

  // A stroke whose mouse is still down: the canvas is told to drop it.
  const cancelled = vi.fn()
  editor.onEditorEvent('gesture:cancelled', cancelled)
  editor.setTool('PENCIL'); editor.pencilBegin(0, 0); editor.pencilAddPoint(20, 30); editor.pencilAddPoint(60, 10)
  editor.undoAction()
  expect(editor.state.pencilState).toBeNull()
  expect(cancelled).toHaveBeenCalledOnce()
  expect(graph.getChildren(page2.id).map((node) => node.id)).toEqual([heading.id])
  onItsPage()

  editor.setTool('PEN'); editor.penAddVertex(0, 0)
  editor.undoAction()
  expect(editor.state.penState).toBeNull()
  onItsPage()

  editor.setTool('SELECT'); editor.select([heading.id]); editor.startTextEditing(heading.id)
  type(editor, heading, 'Sunday market')
  editor.undoAction()
  expect(graph.getNode(heading.id)?.text).toBe('Hi')
  onItsPage()

  editor.setReadOnly(true)
  expect(() => editor.undoAction()).toThrow()
  onItsPage()
})

test('with the Eyedropper, nothing locked or inside something locked stays selected', async () => {
  const { editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const group = graph.createNode('GROUP', page.id, { ...box('Kept'), locked: true })
  const inside = graph.createNode('RECTANGLE', group.id, box('Inside'))
  const free = graph.createNode('RECTANGLE', page.id, box('Free', 60))
  await nextTick()
  const selected = () => [...editor.state.selectedIds]

  editor.select([inside.id])
  click(button('Eyedropper'))
  await nextTick()
  expect(selected()).toEqual([])
  // Chosen after the tool, as from Layers.
  editor.select([inside.id, free.id])
  await nextTick()
  expect(selected()).toEqual([free.id])
  click(button('Lock Free'))
  await nextTick()
  expect(selected()).toEqual([])

  // Its key picks the tool without the toolbar.
  editor.setTool('SELECT'); editor.select([inside.id])
  await nextTick()
  expect(selected()).toEqual([inside.id])
  editor.setTool('EYEDROPPER')
  await nextTick()
  expect(selected()).toEqual([])
})

test.each([['Designer', DESIGNER], ['Easy', undefined]])('Edit text that the engine declines says so in %s view', async (_, view) => {
  const { root, editor, graph, page, button, click } = mountEditor(1280, 900, view)
  // Imported lettering on a path, in a font there are no outlines of.
  const text = graph.createNode('TEXT', page.id, { ...box('Arc'), text: 'Hi', fontFamily: 'Not here', textPathData: {} as SceneNode['textPathData'] })
  await nextTick()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  editor.select([text.id])
  await nextTick()
  click(button('Edit text'))
  await nextTick()
  expect(editor.state.editingTextId).toBeNull()
  if (view === DESIGNER) {
    expect(findAll(root, n => n.role === 'alert').map(textContent).join()).toContain('Couldn’t open text for editing.')
  } else {
    expect(findAll(root, n => n['aria-live'] === 'polite').map(textContent).join()).toContain('Text on a path needs its original font')
  }
})

test('a variant that is loaded late and can’t be says so, and one that loads is taken', async () => {
  const { root, editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const [a, b] = ['Button/Primary', 'Button/Secondary'].map((name, index) => graph.createNode('COMPONENT', page.id, box(name, index * 60)))
  editor.select([a!.id, b!.id])
  await nextTick()
  click(button('Combine as variants'))
  editor.select([a!.id])
  await nextTick()
  click(button('Create instance'))
  await nextTick()
  const { id } = editor.getSelectedNode()!
  const shown = () => graph.getNode(id)!.componentId
  const choose = (value: string) => enter(findAll(root, (n) => n.tag === 'select' && n.class === 'prop-select').at(-1), value)
  const alerts = () => findAll(root, (n) => n.role === 'alert').map(textContent)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const unbuilt = vi.spyOn(editor, 'variantsToLoad')
  const load = vi.spyOn(editor, 'loadSavedVariants')

  unbuilt.mockReturnValueOnce(['unbuilt']); load.mockResolvedValueOnce(false)
  choose('Secondary')
  await vi.waitFor(() => expect(alerts()).toEqual(['Couldn’t change that variant.']), { timeout: 10_000 })
  expect(shown()).toBe(a!.id)

  unbuilt.mockReturnValueOnce(['unbuilt']); load.mockResolvedValueOnce(true)
  choose('Secondary')
  await vi.waitFor(() => expect(shown()).toBe(b!.id), { timeout: 10_000 })
  expect(alerts()).toEqual([])

  // A later choice stands, whenever the earlier one's load ends.
  const late = Promise.withResolvers<boolean>()
  choose('Primary')
  unbuilt.mockReturnValueOnce(['unbuilt']); load.mockReturnValueOnce(late.promise)
  choose('Secondary')
  choose('Primary')
  late.resolve(true)
  await late.promise
  await nextTick()
  expect(shown()).toBe(a!.id)
})

test('two variant properties changed one right after the other are both taken, however late their variants load', async () => {
  const { root, editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const names = ['Size=S, State=Off', 'Size=L, State=Off', 'Size=S, State=On', 'Size=L, State=On']
  const [first, , , last] = names.map((name, index) => graph.createNode('COMPONENT', page.id, box(name, index * 60)).id)
  editor.select(names.map((name) => graph.getChildren(page.id).find((node) => node.name === name)!.id))
  await nextTick()
  click(button('Combine as variants'))
  editor.select([first!])
  await nextTick()
  click(button('Create instance'))
  await nextTick()
  const { id } = editor.getSelectedNode()!
  const [size, state] = findAll(root, (n) => n.tag === 'select' && n.class === 'prop-select').slice(-2)
  const [sizeLoads, stateLoads, both] = [1, 2, 3].map(() => Promise.withResolvers<boolean>())
  const unbuilt = vi.spyOn(editor, 'variantsToLoad')
  const load = vi.spyOn(editor, 'loadSavedVariants')

  unbuilt.mockReturnValueOnce(['large']); load.mockReturnValueOnce(sizeLoads!.promise)
  enter(size, 'L')
  unbuilt.mockReturnValueOnce(['on']); load.mockReturnValueOnce(stateLoads!.promise)
  enter(state, 'On')
  sizeLoads!.resolve(true)
  await vi.waitFor(() => expect(graph.getNode(graph.getNode(id)!.componentId!)?.name).toContain('Size=L'), { timeout: 10_000 })
  // The one that fits both isn't built either.
  unbuilt.mockReturnValueOnce(['large and on']); load.mockReturnValueOnce(both!.promise)
  stateLoads!.resolve(true)
  await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(3), { timeout: 10_000 })
  both!.resolve(true)
  await vi.waitFor(() => expect(graph.getNode(id)!.componentId).toBe(last), { timeout: 10_000 })
})

// What is marked, a report's picture leaves out: web-parts tests that in a browser. Here: the design shows nowhere else.
test('a report’s picture leaves out the title, the words and the names of a design, in both views', async () => {
  const { root, editor, graph, page, button, click } = mountEditor(1280, 900, { [VIEW_STORAGE_KEY]: 'easy' })
  graph.updateNode(page.id, { name: 'Own page' })
  const text = graph.createNode('TEXT', page.id, { name: 'Own layer', text: 'Own words', width: 200, height: 40 })
  editor.select([text.id])
  const title = findAll(root, node => node['aria-label'] === 'Design title')[0]!
  ;(title.onInput as (event: object) => void)({ target: { value: 'Own title' } })
  const isLeftOut = (node?: Node): boolean => !!node && ('data-private' in node || isLeftOut(node.parent))
  const own = () => findAll(root, node => /^Own /.test(String(node.value ?? node.text ?? '').trim()))
  for (const [open, shows] of [['Text', 'Own words'], ['Layers', 'Own layer'], ['Designer', 'Own page']]) {
    click(button(open!))
    await nextTick()
    await nextTick()
    expect(own().map(node => String(node.value ?? node.text).trim()), open).toEqual(expect.arrayContaining(['Own title', shows]))
    expect(own().filter(node => !isLeftOut(node)), open).toEqual([])
  }
})

test('a report’s picture leaves out every window over the design', () => {
  const windows = globSync('src/editor/*.vue').flatMap(file => readFileSync(file, 'utf8').match(/<dialog[^>]*>/g) ?? [])
  expect(windows.length).toBeGreaterThan(3)
  expect(windows.filter(each => !each.includes(' data-private '))).toEqual([])
})
