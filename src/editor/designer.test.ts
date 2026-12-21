// @vitest-environment vue-client
import { createRenderer, defineComponent, h, nextTick, onMounted, onUnmounted } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import type { Editor, SceneGraph, SceneNode } from '../engine/index.ts'
import { VIEW_STORAGE_KEY } from './view.ts'

const harness = vi.hoisted(() => ({
  mounts: 0,
  unmounts: 0,
  editor: null as Editor | null,
  graph: null as SceneGraph | null,
  page: null as SceneNode | null,
  triggerReady: null as (() => void) | null,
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
  onTestFinished(() => { app.unmount(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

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
  expect(editor.getSelectedNode()?.layoutMode).not.toBe('NONE')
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
