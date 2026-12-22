// @vitest-environment vue-client
import { createRenderer, defineComponent, h, nextTick, onMounted, onUnmounted } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import type { Editor, SceneGraph, SceneNode } from '../engine/index.ts'
import { readFileSync } from 'node:fs'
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
    shortcuts: { keys: string | string[]; run: () => unknown }[]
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
    await vi.waitFor(() => expect(editor.state.currentPageId).toBe(id), { timeout: 10_000 })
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

  // The engine's Page Up and Down keys end them too, then go on to change the page.
  await open('Page 1', page.id)
  editor.setTool('PEN'); editor.penAddVertex(0, 0); editor.penAddVertex(40, 40)
  const pageKey = harness.keys!.shortcuts.find((shortcut) => [shortcut.keys].flat().includes('PageDown'))!
  expect(pageKey.run()).toBe(false)
  expect(editor.state.penState).toBeNull()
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

test('ordinarily named components combine into a variant property that Add variant extends', async () => {
  const { editor, graph, page, button, click } = mountEditor(1280, 900, DESIGNER)
  const a = graph.createNode('COMPONENT', page.id, box('Rectangle 1'))
  const b = graph.createNode('COMPONENT', page.id, box('Rectangle 2', 60))
  editor.select([a.id, b.id])
  await nextTick()
  click(button('Combine as variants'))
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
  editor.select([graph.createNode('COMPONENT', page.id, box('Made', 120)).id])
  await nextTick()
  expect(button('Create component')).toBeUndefined()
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
  editor.undoAction(); editor.undoAction()
  expect(graph.getNode(mask.id)).toMatchObject({ opacity: 1, blendMode: 'PASS_THROUGH' })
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
