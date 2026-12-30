// @vitest-environment vue-client
import '../engine/test-assets.ts'
import { createRenderer, defineComponent, effectScope, h, markRaw, nextTick, onMounted, onUnmounted, shallowRef } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { clipboard, type Clipboard } from '../../tests/helpers/clipboard.ts'
import { createStagePair } from '../../tests/helpers/stage-pair.ts'
import * as downloads from '../download/download.ts'
import { useEditorKeyboard, type Editor, type SceneGraph, type SceneNode } from '../engine/index.ts'
import * as engine from '../engine/index.ts'
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { VIEW_STORAGE_KEY } from './view.ts'
import { LayerThumbnails } from '../engine/designer.ts'
import { openFigBytes, serializeDocument } from '../engine/document-io.ts'
import { createBrowserStore } from '../storage/browser-store.ts'
import { createStubIndexedDB } from '../storage/stub-idb.ts'

// Canvas input decides whether to listen on window when the engine loads.
vi.hoisted(() => { vi.stubGlobal('window', new EventTarget()) })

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

vi.mock('@hubnx/web-parts/feedback-dialog', () => ({ openFeedback: vi.fn() }))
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
    useEditorKeyboard: vi.fn((options: NonNullable<typeof harness.keys>) => { harness.keys = options }),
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
  const capture = new Set<EventListener>()
  const win = {
    innerWidth: width,
    innerHeight: height,
    location: { search: '' },
    addEventListener(type: string, fn: EventListener, options?: boolean | AddEventListenerOptions) {
      if (options === true || (options && options.capture)) capture.add(fn)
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
    /** What the window hears before anything in the page does. */
    press(type: 'keydown' | 'pointerdown' | 'pagehide', key?: string) { for (const fn of listeners.get(type) ?? []) fn({ type, key } as unknown as Event) },
    clipboard(type: 'cut' | 'paste', clipboardData: Clipboard) {
      const event = Object.assign(new Event(type, { cancelable: true }), { clipboardData })
      for (const fn of listeners.get(type) ?? []) fn(event)
      return event
    },
    keydown(target: Node, key: string, code = key, modifiers: Partial<Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'shiftKey'>> = {}) {
      const path: Node[] = []
      for (let node: Node | undefined = target; node; node = node.parent) path.push(node)
      const event = Object.assign(new Event('keydown', { cancelable: true }), {
        key, code, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...modifiers, composedPath: () => path,
      })
      Object.defineProperty(event, 'target', { value: target })
      const handlers = listeners.get('keydown')!
      for (const fn of handlers) if (capture.has(fn)) fn(event)
      for (const node of path) {
        if (event.cancelBubble) break
        for (const handler of [node.onKeydown].flat()) if (typeof handler === 'function') handler(event)
      }
      if (!event.cancelBubble) for (const fn of handlers) if (!capture.has(fn)) fn(event)
      return event
    },
  }
  vi.stubGlobal('window', win)
  vi.stubGlobal('localStorage', storage)

  // A click leaves the field that actually has focus, even after a panel has been rebuilt.
  let focused: Node | undefined
  function focus(node: Node) {
    const previous = focused
    focused = node
    if (previous !== node && typeof previous?.onBlur === 'function') previous.onBlur({ target: previous })
  }
  const root: Node = { tag: 'root', children: [], focus: vi.fn() }
  const renderer = createRenderer<Node, Node>({
    createElement(tag) {
      const node: Node = {
        tag, tagName: tag.toUpperCase(), children: [], focus: vi.fn(() => focus(node)), scrollIntoView: () => {}, scrollTop: 0,
        showModal() { node.open = true }, close() { node.open = false }, options: [],
        closest(selector: string) {
          for (let parent: Node | undefined = node; parent; parent = parent.parent) {
            if (parent.id && selector.includes('#' + parent.id)) return parent
            if (selector.includes('[data-layer-search]') && parent['data-layer-search'] != null) return parent
          }
          return null
        },
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        addEventListener(type: string, fn: EventListener) { node[`__ev_${type}`] = fn },
        removeEventListener(type: string) { delete node[`__ev_${type}`] },
      }
      return markRaw(node)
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
    focus(node!)
    ;(node!.onClick as (e: Record<string, unknown>) => void)(event)
  }
  return { root, storage, win, editor: harness.editor!, graph: harness.graph!, page: harness.page!, button, click, activeElement: () => focused }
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

test('Appearance stays open across the switch to Designer and back with one canvas and one set of controls', async () => {
  const { root, editor, graph, page, button, click } = mountEditor()
  const layer = graph.createNode('TEXT', page.id, { text: 'Headline' })
  editor.select([layer.id])
  const opener = button('Appearance')
  expect(opener).toBeDefined()
  click(opener)
  await nextTick()
  const panels = () => findAll(root, node => node.class === 'appearance-panel')
  const [panel] = panels()
  expect(panel).toBeDefined()
  for (const view of ['Designer', 'Easy']) {
    click(button(view))
    await nextTick()
    expect(button(view)?.['aria-pressed']).toBe(true)
    expect(button('Appearance')).toBe(opener)
    expect(opener!['aria-expanded']).toBe(true)
    expect(panels()).toHaveLength(1)
    expect(panels()[0]).toBe(panel)
    expect(editor.getSelectedNode()).toStrictEqual(layer)
    expect(graph.getNode(layer.id)).toBe(layer)
    expect(harness.mounts).toBe(1)
    expect(harness.unmounts).toBe(0)
  }
})

test('Escape in Appearance closes it and returns focus without dismissing Find', async () => {
  const { root, button, click, win, activeElement } = mountEditor()
  await nextTick()
  const find = findAll(root, node => node['aria-labelledby'] === 'find-title')[0]!
  find.show = () => { find.open = true }
  findAll(find, node => node.tag === 'input')[0]!.select = vi.fn()
  click(button('Find and replace'))
  const opener = button('Appearance')!
  click(opener)
  await nextTick()
  expect(find.open).toBe(true)
  expect(opener['aria-expanded']).toBe(true)
  expect(textContent(activeElement())).toBe('Close')
  win.keydown(activeElement()!, 'Escape')
  await nextTick()
  expect(find.open).toBe(true)
  expect(opener['aria-expanded']).toBe(false)
  expect(activeElement()).toBe(opener)
  win.keydown(opener, 'Escape')
  expect(find.open).toBe(false)
  expect(activeElement()).toBe(button('Find and replace'))
})

test.each(['Backspace', 'Delete'])('%s only deletes an imported guide from the canvas, never from Appearance, the title or the report form', async key => {
  const { editor, page, root, win, button, click, activeElement } = mountEditor()
  const frame = editor.graph.createNode('FRAME', page.id, { width: 300, height: 240 })
  editor.addGuide(frame.id, 'x', 80)
  expect(frame.guides).toHaveLength(1)
  expect(await openFigBytes(editor, await serializeDocument(editor))).toBe(true)
  const owner = editor.graph.getChildren(editor.state.currentPageId)[0]!
  expect(owner.guides).toHaveLength(1)
  const selected = { ownerId: owner.id, guideId: owner.guides[0]!.id }
  editor.setSelectedGuide(selected)
  canvasInput(editor, root)
  click(button('Appearance'))
  await nextTick()
  const theme = findAll(root, node => node.name === 'theme')[0]!
  const title = findAll(root, node => node['aria-label'] === 'Design title')[0]!
  const form: Node = { tag: 'dialog', children: [], focus: vi.fn(), addEventListener(type: string, fn: EventListener) { if (type === 'keydown') form.onKeydown = fn } }
  const report: Node = { tag: 'textarea', name: 'report', children: [], parent: form, focus: vi.fn() }
  vi.stubGlobal('document', { ...globalThis.document, querySelector: (selector: string) => selector === '.feedback-popup[open]' ? form : null })
  click(button('Feedback'))
  expect(form.onKeydown).toBeDefined()
  for (const control of [activeElement()!, theme, title, report]) {
    control.focus()
    const event = win.keydown(control, key)
    expect(owner.guides, String(control['aria-label'] ?? control.name ?? textContent(control))).toHaveLength(1)
    expect(event.defaultPrevented).toBe(false)
    expect(editor.state.guides.selected).toEqual(selected)
  }
  const canvas = findAll(root, node => node.tag === 'canvas-surface')[0]!
  canvas.focus()
  expect(win.keydown(canvas, key).defaultPrevented).toBe(true)
  expect(owner.guides).toHaveLength(0)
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

test('a unit stays in one piece beside its number', () => {
  // A number field takes all the room it can, and the spacing fields let words break anywhere.
  expect(readFileSync(join(import.meta.dirname, 'designer.css'), 'utf8')).toMatch(/^\.field-unit \{[^}]*flex: none;/m)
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
  const windows = globSync('src/{editor,download,storage}/*.vue').flatMap(file => readFileSync(file, 'utf8').match(/<dialog[^>]*>/g) ?? [])
  expect(windows.length).toBeGreaterThan(3)
  expect(windows.filter(each => !each.includes(' data-private '))).toEqual([])
})

function designerDocks(width = 1280, height = 900) {
  const app = mountEditor(width, height, DESIGNER)
  const { root, click, button } = app
  const field = (label: string) => findAll(root, n => n['aria-label'] === label)[0]!
  const list = () => findAll(root, n => n.class === 'layer-list')[0]!
  const names = () => findAll(root, n => n.class === 'layer-name truncate').map(textContent)
  const row = (name: string) => findAll(root, n => n.title === name && n.class === 'layer-select')[0]!
  const input = (label: string, value: string) => {
    const target = field(label)
    target.value = value
    ;(target.onInput as Function)({ target })
    return target
  }
  const spacing = (label: string, value: string) => {
    const target = input(label, value)
    ;(target.onBlur as Function)({ target })
  }
  const search = async (name: string, kind = 'All layers') => {
    click(button('Search'))
    await nextTick()
    input('Layer name', name)
    enter(field('Type'), kind)
    await nextTick()
  }
  return { ...app, field, list, names, row, input, spacing, search }
}

test('Layers search combines literal names and kinds across collapsed, hidden and locked layers', async () => {
  const { graph, page, editor, field, row, button, click, names, search } = designerDocks()
  const group = graph.createNode('GROUP', page.id, box('Cards'))
  const nested = graph.createNode('FRAME', group.id, box('Bring.1'))
  graph.createNode('FRAME', page.id, box('BringX1'))
  graph.createNode('TEXT', page.id, { ...box('Bring.1 title'), visible: false, locked: true })
  graph.createNode('RECTANGLE', page.id, { ...box('Bring.1 photo'), fills: [
    { type: 'IMAGE', visible: true, opacity: 1, color: { r: 0, g: 0, b: 0, a: 1 } },
  ] })
  graph.createNode('INSTANCE', page.id, box('Bring.1 copy'))
  const second = graph.createNode('FRAME', page.id, box('Also bring.1'))
  await nextTick()
  click(button('Expand Cards'))
  await nextTick()
  expect(names()).toContain(nested.name)
  click(button('Collapse Cards'))
  await nextTick()
  expect(names()).not.toContain(nested.name)
  await search('  BRING.1  ', 'Frames')
  expect(field('Layer name').focus).toHaveBeenCalled()
  expect(names()).toEqual([second.name, nested.name])
  click(row(nested.name))
  await nextTick()
  expect(editor.getSelectedNode()?.id).toBe(nested.id)
  click(button('Clear'))
  await nextTick()
  expect(button('Expand Cards')).toBeTruthy()
  expect(names()).not.toContain(nested.name)
  for (const [kind, name] of [['Pictures', 'Bring.1 photo'], ['Components', 'Bring.1 copy'], ['Text', 'Bring.1 title']] as const) {
    enter(field('Type'), kind)
    await nextTick()
    expect(names()).toEqual([name])
  }
  click(button('Show Bring.1 title'))
  click(button('Unlock Bring.1 title'))
  await nextTick()
  expect(button('Hide Bring.1 title')).toBeTruthy()
  expect(button('Lock Bring.1 title')).toBeTruthy()
  enter(field('Type'), 'Frames')
  await nextTick()
  click(row(second.name))
  click(row(nested.name), { shiftKey: true })
  expect([...editor.state.selectedIds]).toEqual([nested.id])
  click(row(second.name), { shiftKey: true })
  expect([...editor.state.selectedIds]).toEqual([second.id])
  click(row(nested.name))
  click(row(second.name), { ctrlKey: true })
  expect(editor.state.selectedIds).toEqual(new Set([nested.id, second.id]))
  click(row(second.name), { metaKey: true })
  expect([...editor.state.selectedIds]).toEqual([nested.id])
})

test('Layers search pages in tree order, follows renames and resets on page change', async () => {
  const { editor, graph, page, root, button, click, search, names, field, row, input } = designerDocks()
  const other = graph.addPage('Other page')
  graph.createNode('FRAME', other.id, box('Item elsewhere'))
  const layers = Array.from({ length: 51 }, (_, i) => graph.createNode('FRAME', page.id, box('Item ' + i)))
  await nextTick()
  await search('item')
  expect(names()).toEqual(layers.slice(1).reverse().map(n => n.name))
  expect(textContent(root)).toContain('1–50 of 51')
  click(findAll(root, n => n.tag === 'button' && textContent(n) === 'Next')[0])
  await nextTick()
  expect(names()).toEqual(['Item 0'])
  expect(textContent(root)).toContain('51–51 of 51')
  click(findAll(root, n => n.tag === 'button' && textContent(n) === 'Previous')[0])
  await nextTick()
  expect(names()[0]).toBe('Item 50')
  input('Layer name', 'Item 50')
  await nextTick()
  expect(names()).toEqual(['Item 50'])
  const focus = field('Layer name').focus.mockClear()
  row('Item 50').parent!.matches = (selector: string) => selector === ':focus-within'
  editor.renameNode(layers[50]!.id, 'Changed')
  await nextTick()
  expect(focus).toHaveBeenCalled()
  expect(names()).toEqual([])
  expect(textContent(root)).toContain('No matching layers. Clear the filters.')
  graph.deleteNode(graph.getChildren(other.id)[0]!.id)
  click(button('Other page'))
  await shows(editor, other.id)
  expect(field('Layer name')).toBeUndefined()
  expect(textContent(root)).toContain('No layers yet')
  click(button('Search'))
  await nextTick()
  expect(field('Layer name').value).toBe('')
  expect(field('Type').value).toBe('All layers')
})

test('Layers keeps a scrollable row below the filters and blend controls on short screens', async () => {
  const { graph, page, editor, row, search } = designerDocks(900, 500)
  const frame = graph.createNode('FRAME', page.id, box('Card'))
  editor.select([frame.id])
  await nextTick()
  await search('card')
  const list = row(frame.name).parent!.parent!
  expect(list.class).toBe('layer-list')
  const section = list.parent!.parent!
  expect(section.class).toBe('dock-section layers-section')
  expect(section.children.map(node => node.class)).toEqual(expect.arrayContaining(['layer-filters', 'layer-blend']))
  const css = readFileSync(join(import.meta.dirname, 'designer.css'), 'utf8')
  expect(css).toMatch(/\.layers-section > :has\(> \.layer-list\)\s*\{[^}]*min-height: var\(--space-16\)/)
  expect(css).toMatch(/\.layers-section\s*\{[^}]*overflow-y: auto/)
})

test('Layers searches the page even when the slide on stage is empty', async () => {
  const { editor, graph, root, names, search, input, click, row } = designerDocks()
  const first = editor.addSlide()!
  const second = editor.addSlide()!
  const frame = graph.createNode('FRAME', second, box('On slide two'))
  editor.focusSlide(first)
  await vi.waitFor(() => expect(textContent(root)).toContain('No layers yet'), { timeout: 10_000 })
  await search('slide two', 'Frames')
  expect(textContent(root)).toContain('1–1 of 1')
  expect(names()).toEqual(['On slide two'])
  expect(textContent(root)).not.toContain('No layers yet')
  input('Layer name', 'missing')
  await nextTick()
  expect(textContent(root)).toContain('No matching layers')
  expect(textContent(root)).not.toContain('No layers yet')
  input('Layer name', 'slide two')
  await nextTick()
  expect(editor.state.focusedSlideId).toBe(first)
  click(row(frame.name))
  await nextTick()
  expect(editor.getSelectedNode()?.id).toBe(frame.id)
  expect(editor.state.focusedSlideId).toBe(second)
})

test('changing either filter starts the first page of matches at the top', async () => {
  const { graph, page, search, input, field, list, names } = designerDocks()
  for (let i = 0; i < 50; i++) graph.createNode('FRAME', page.id, box('Card title ' + i))
  graph.createNode('TEXT', page.id, box('Card title text'))
  graph.createNode('FRAME', page.id, box('Card body'))
  await nextTick()
  await search('card')
  expect(names()[0]).toBe('Card body')
  list().scrollTop = 2000
  input('Layer name', 'card title')
  await nextTick()
  expect(names()[0]).toBe('Card title text')
  expect(list().scrollTop).toBe(0)
  list().scrollTop = 2000
  enter(field('Type'), 'Frames')
  await nextTick()
  expect(names()[0]).toBe('Card title 49')
  expect(list().scrollTop).toBe(0)
})

test('each full page of matches starts at the top', async () => {
  const { root, graph, page, search, click, list, names } = designerDocks()
  for (let i = 0; i < 100; i++) graph.createNode('FRAME', page.id, box('Item ' + i))
  await nextTick()
  await search('item')
  for (const [label, first] of [['Next', 'Item 49'], ['Previous', 'Item 99']] as const) {
    list().scrollTop = 2000
    click(findAll(root, n => n.tag === 'button' && textContent(n) === label)[0])
    await nextTick()
    expect(names()[0]).toBe(first)
    expect(list().scrollTop).toBe(0)
  }
})

async function useRealKeyboard() {
  const engine = await vi.importActual<typeof import('../engine/index.ts')>('../engine/index.ts')
  vi.mocked(useEditorKeyboard).mockImplementationOnce(engine.useEditorKeyboard)
  for (const name of ['Element', 'HTMLElement', 'HTMLTextAreaElement']) vi.stubGlobal(name, class {})
  vi.stubGlobal('HTMLInputElement', class { static [Symbol.hasInstance](node: Node) { return node?.tag === 'input' } })
  vi.stubGlobal('HTMLButtonElement', class { static [Symbol.hasInstance](node: Node) { return node.tag === 'button' } })
}

test('Layers keeps letters, Space in Type and Escape on Clear away from the canvas shortcuts', async () => {
  await useRealKeyboard()
  const { editor, graph, page, search, button, field, root, win } = designerDocks()
  const layer = graph.createNode('FRAME', page.id, box('Result'))
  editor.select([layer.id])
  await nextTick()
  await search('r')
  expect(win.keydown(field('Layer name'), 'r', 'KeyR').defaultPrevented).toBe(false)
  expect(win.keydown(field('Type'), 'r', 'KeyR').defaultPrevented).toBe(false)
  expect(editor.state.activeTool).toBe('SELECT')
  expect(win.keydown(field('Type'), ' ', 'Space').defaultPrevented).toBe(false)
  expect(editor.state.activeTool).toBe('SELECT')
  expect(button('Search')!['aria-expanded']).toBe(true)
  win.keydown(button('Clear')!, 'Escape')
  await nextTick()
  expect(field('Layer name')).toBeUndefined()
  expect(button('Search')!.focus).toHaveBeenCalled()
  expect(button('Search')!['aria-expanded']).toBe(false)
  expect([...editor.state.selectedIds]).toEqual([layer.id])
  const canvas = findAll(root, node => node.tag === 'canvas-surface')[0]!
  win.keydown(canvas, 'r', 'KeyR')
  expect(editor.state.activeTool).toBe('RECTANGLE')
  win.keydown(canvas, 'Escape')
  expect(editor.state.selectedIds.size).toBe(0)
  expect(win.keydown(canvas, ' ', 'Space').defaultPrevented).toBe(true)
  expect(editor.state.activeTool).toBe('HAND')
})

const flow = { name: 'Bring', layoutMode: 'HORIZONTAL', layoutDirection: 'LTR', width: 300, height: 240,
  primaryAxisSizing: 'FIXED', counterAxisSizing: 'FIXED', paddingTop: 1, paddingRight: 2, paddingBottom: 3, paddingLeft: 4, itemSpacing: 8 } as const

test('a spacing draft survives the automatic switch to Easy and back without editing the design', async () => {
  const { graph, page, editor, root, win, field, input, click, button } = designerDocks(900)
  const frame = graph.createNode('FRAME', page.id, flow)
  editor.select([frame.id])
  await nextTick()
  click(button('Properties'))
  await nextTick()
  const panel = findAll(root, node => node.id === 'designer-properties')[0]!
  panel.matches = (selector: string) => selector === ':focus-within'
  vi.stubGlobal('document', { querySelector: (selector: string) => selector.startsWith('.easy-rail') ? button('Elements') : null })
  const gap = input('Gap', '27')
  gap.focus()
  expect(gap.value).toBe('27')
  win.dispatchResize(899, 900)
  await nextTick()
  expect(field('Gap')).toBeUndefined()
  await nextTick()
  expect(button('Elements')!.focus).toHaveBeenCalled()
  expect(frame.itemSpacing).toBe(8)
  win.dispatchResize(900, 900)
  await nextTick()
  expect(field('Gap').value).toBe('27')
  expect(field('Gap').focus).toHaveBeenCalled()
  expect(frame.itemSpacing).toBe(8)
  win.keydown(field('Gap'), 'Escape')
  await nextTick()
  expect(Number(field('Gap').value)).toBe(8)
  expect(editor.undo.canUndo).toBe(false)
})

test('a padding draft kept through Easy stays off the newly selected frame', async () => {
  const { graph, page, editor, win, field, input } = designerDocks()
  const frame = graph.createNode('FRAME', page.id, flow)
  const other = graph.createNode('FRAME', page.id, { ...flow, paddingTop: 20 })
  editor.select([frame.id])
  await nextTick()
  input('Padding top', '12')
  win.dispatchResize(899, 900)
  await nextTick()
  win.dispatchResize(1280, 900)
  await nextTick()
  expect(field('Padding top').value).toBe('12')
  win.dispatchResize(899, 900)
  await nextTick()
  editor.select([other.id])
  win.dispatchResize(1280, 900)
  await nextTick()
  expect(Number(field('Padding top').value)).toBe(20)
  expect(frame.paddingTop).toBe(1)
})

test.each(['FRAME', 'RECTANGLE'] as const)('a hidden Gap draft survives selecting a different %s and returning', async kind => {
  const { graph, page, editor, win, field, input, click, button, row } = designerDocks()
  const frame = graph.createNode('FRAME', page.id, flow)
  const other = graph.createNode(kind, page.id, kind === 'FRAME' ? { ...flow, name: 'Other', itemSpacing: 20 } : box('Other'))
  editor.select([frame.id])
  await nextTick()
  input('Gap', '27').focus()
  expect(field('Gap').value).toBe('27')
  win.dispatchResize(1279, 900)
  await nextTick()
  expect(field('Gap')).toBeUndefined()
  click(row(other.name))
  await nextTick()
  expect(editor.getSelectedNode()?.id).toBe(other.id)
  click(row(frame.name))
  await nextTick()
  click(button('Properties'))
  await nextTick()
  expect(field('Gap').value).toBe('27')
  expect(field('Gap').focus).toHaveBeenCalled()
  expect(frame.itemSpacing).toBe(8)
  click(row(other.name))
  if (kind === 'FRAME') expect(other.itemSpacing).toBe(20)
  expect(frame.itemSpacing).toBe(27)
  editor.undoAction()
  expect(frame.itemSpacing).toBe(8)
})

test('a late blur cannot commit the Gap restored on a different frame', async () => {
  const { graph, page, editor, win, field, input } = designerDocks()
  const original = graph.createNode('FRAME', page.id, flow)
  const other = graph.createNode('FRAME', page.id, { ...flow, itemSpacing: 20 })
  editor.select([original.id])
  await nextTick()
  input('Gap', '27').focus()
  win.dispatchResize(1279, 900)
  await nextTick()
  editor.select([other.id])
  win.dispatchResize(1280, 900)
  await nextTick()
  expect(Number(field('Gap').value)).toBe(20)
  const leaving = input('Gap', '32')
  leaving.focus()
  editor.select([original.id])
  ;(leaving.onBlur as Function)({ target: leaving })
  await nextTick()
  expect(original.itemSpacing).toBe(8)
  expect(other.itemSpacing).toBe(20)
  expect(field('Gap').value).toBe('27')
})

test.each([
  ['ctrlKey', 1280], ['metaKey', 1280], ['ctrlKey', 1279],
] as const)('%s + S saves the Gap before blur at %i px', async (modifier, width) => {
  vi.stubGlobal('indexedDB', createStubIndexedDB().idb)
  const { graph, page, editor, win, input, root, field, button } = designerDocks()
  const frame = graph.createNode('FRAME', page.id, flow)
  editor.select([frame.id])
  await nextTick()
  const gap = input('Gap', '27')
  gap.focus()
  expect(gap.value).toBe('27')
  win.dispatchResize(width, 900)
  await nextTick()
  if (width < 1280) expect(field('Gap')).toBeUndefined()
  else expect(field('Gap')).toBe(gap)
  expect(frame.itemSpacing).toBe(8)
  const target = field('Gap') ?? button('Properties')!
  expect(win.keydown(target, 's', 'KeyS', { [modifier]: true }).defaultPrevented).toBe(true)
  await vi.waitFor(() => expect(textContent(root)).toContain('Saved in this browser'), { timeout: 10_000 })
  const store = createBrowserStore()
  const [design] = await store.list()
  const saved = await store.load(design!.id)
  expect(editor.undo.peekUndo()?.label).toBe('Gap 27 px')
  editor.undoAction()
  expect(frame.itemSpacing).toBe(8)
  expect(await openFigBytes(editor, saved!.bytes)).toBe(true)
  expect(editor.graph.getNode(frame.id)?.itemSpacing).toBe(27)
})

test('Save in Easy keeps hidden spacing on its own frames without changing the selection', async () => {
  vi.stubGlobal('indexedDB', createStubIndexedDB().idb)
  const { graph, page, editor, win, input, root, field, button } = designerDocks()
  const frame = graph.createNode('FRAME', page.id, flow)
  const other = graph.createNode('FRAME', page.id, { ...flow, itemSpacing: 20 })
  editor.select([frame.id])
  await nextTick()
  input('Gap', '27').focus()
  win.dispatchResize(1279, 900)
  await nextTick()
  editor.select([other.id])
  win.dispatchResize(1280, 900)
  await nextTick()
  input('Padding top', '12').focus()
  expect(field('Padding top').value).toBe('12')
  win.dispatchResize(899, 900)
  await nextTick()
  expect(field('Padding top')).toBeUndefined()
  expect(frame.itemSpacing).toBe(8)
  expect(other.paddingTop).toBe(1)
  win.keydown(button('Elements')!, 's', 'KeyS', { metaKey: true })
  await vi.waitFor(() => expect(textContent(root)).toContain('Saved in this browser'), { timeout: 10_000 })
  expect(editor.getSelectedNode()?.id).toBe(other.id)
  editor.undoAction()
  expect(other.paddingTop).toBe(1)
  expect(frame.itemSpacing).toBe(27)
  const store = createBrowserStore()
  const [design] = await store.list()
  const saved = await store.load(design!.id)
  expect(await openFigBytes(editor, saved!.bytes)).toBe(true)
  expect(editor.graph.getNode(frame.id)).toMatchObject({ itemSpacing: 27, paddingTop: 1 })
  expect(editor.graph.getNode(other.id)).toMatchObject({ itemSpacing: 20, paddingTop: 12 })
})

function spacingDesign() {
  vi.stubGlobal('indexedDB', createStubIndexedDB().idb)
  const app = designerDocks()
  const { graph, page, editor, win, input, field, root } = app
  const frame = graph.createNode('FRAME', page.id, flow)
  editor.select([frame.id])
  async function foldGap(width = 1279) {
    await nextTick()
    input('Gap', '27').focus()
    expect(field('Gap').value).toBe('27')
    win.dispatchResize(width, 900)
    await nextTick()
    expect(field('Gap')).toBeUndefined()
    expect(frame.itemSpacing).toBe(8)
  }
  const saved = () => vi.waitFor(() => expect(textContent(root)).toContain('Saved in this browser'), { timeout: 10_000 })
  const save = () => win.keydown(field('Gap') ?? app.button('Properties')!, 's', 'KeyS', { ctrlKey: true })
  return { ...app, frame, foldGap, save, saved }
}

function captureFile() {
  const write = vi.fn(async (_: Uint8Array) => {})
  window.showSaveFilePicker = async () => ({ createWritable: async () => ({ write, close: async () => {} }) })
  return write
}

test('Undo takes the folded Gap before finished text and autosave leaves the Gap available to Redo', async () => {
  const { editor, graph, page, frame, button, click, foldGap, saved } = spacingDesign()
  const text = graph.createNode('TEXT', page.id, { ...box('Title'), text: 'Hi' })
  editor.select([text.id])
  editor.startTextEditing(text.id)
  type(editor, text, 'Hello')
  editor.commitTextEdit()
  expect(text.text).toBe('Hello')
  editor.select([frame.id])
  await foldGap()
  click(button('Undo'))
  expect(editor.undo.peekRedo()?.label).toBe('Gap 27 px')
  await saved()
  expect(text.text).toBe('Hello')
  expect(frame.itemSpacing).toBe(8)
  expect(button('Redo')?.title).toBe('Redo Gap 27 px')
  click(button('Redo'))
  expect(frame.itemSpacing).toBe(27)
  const store = createBrowserStore()
  const [design] = await store.list()
  const stored = await store.load(design!.id)
  expect(await openFigBytes(editor, stored!.bytes)).toBe(true)
  expect(editor.graph.getNode(text.id)?.text).toBe('Hello')
  expect(editor.graph.getNode(frame.id)?.itemSpacing).toBe(8)
})

test('the Undo button and shortcut work when the folded Gap is the only edit', async () => {
  await useRealKeyboard()
  const { editor, frame, button, foldGap, root, win, activeElement } = spacingDesign()
  await nextTick()
  const panel = findAll(root, node => node.id === 'designer-properties')[0]!
  panel.matches = (selector: string) => selector === ':focus-within' && activeElement()?.['aria-label'] === 'Gap'
  await foldGap()
  await nextTick()
  expect(activeElement()).toBe(button('Properties'))
  expect(editor.undo.canUndo).toBe(false)
  expect(button('Undo')).toMatchObject({ disabled: false, title: 'Undo Gap 27 px' })
  expect(win.keydown(activeElement()!, 'z', 'KeyZ', { ctrlKey: true }).defaultPrevented).toBe(true)
  expect(editor.undo.peekRedo()?.label).toBe('Gap 27 px')
  editor.redoAction()
  expect(frame.itemSpacing).toBe(27)
})

function canvasInput(editor: Editor, root: Node) {
  const { stage, canvas, fire } = createStagePair({ left: 0, top: 0, width: 800, height: 600 })
  const mounted = findAll(root, node => node.class === 'canvas-stage')[0]!
  stage.addEventListener('mousedown', mounted.__ev_mousedown as EventListener, true)
  const scope = effectScope()
  onTestFinished(() => scope.stop())
  const noLabel = () => null
  scope.run(() => engine.useCanvasInput(shallowRef(canvas as unknown as HTMLCanvasElement), editor, noLabel, noLabel, noLabel))
  return fire
}

test('autosave during Scale keeps the folded Gap as the starting value for the drag and Undo', async () => {
  await useRealKeyboard()
  const { editor, frame, button, root, win, foldGap, saved } = spacingDesign()
  const fire = canvasInput(editor, root)
  await foldGap()
  win.keydown(button('Properties')!, 'k', 'KeyK')
  expect(editor.state.activeTool).toBe('SCALE')
  fire('mousedown', { button: 0, detail: 1, clientX: 300, clientY: 240 })
  fire('mousemove', { clientX: 600, clientY: 480 })
  expect(frame.width).toBe(600)
  await saved()
  fire('mouseup', { button: 0, clientX: 600, clientY: 480 })
  expect(editor.undo.peekUndo()?.label).toBe('Scale')
  expect(frame.itemSpacing).toBe(54)
  editor.undoAction()
  expect(frame).toMatchObject({ width: 300, itemSpacing: 27 })
  expect(editor.undo.peekUndo()?.label).toBe('Gap 27 px')
  await nextTick()
  await saved()
  const store = createBrowserStore()
  const [design] = await store.list()
  expect(design?.revision).toBe(2)
  const stored = await store.load(design!.id)
  editor.undoAction()
  expect(frame.itemSpacing).toBe(8)
  expect(await openFigBytes(editor, stored!.bytes)).toBe(true)
  expect(editor.graph.getNode(frame.id)).toMatchObject({ width: 300, itemSpacing: 27 })
})

test('autosave during a rectangle drag keeps the drawing and the folded Gap as separate steps', async () => {
  await useRealKeyboard()
  const { editor, frame, button, graph, root, win, foldGap, saved } = spacingDesign()
  const fire = canvasInput(editor, root)
  await foldGap()
  win.keydown(button('Properties')!, 'r', 'KeyR')
  expect(editor.state.activeTool).toBe('RECTANGLE')
  fire('mousedown', { button: 0, detail: 1, clientX: 400, clientY: 300 })
  fire('mousemove', { clientX: 480, clientY: 350 })
  const rectangle = editor.getSelectedNode()!
  const shape = { type: 'RECTANGLE', width: 80, height: 50 }
  expect(rectangle).toMatchObject(shape)
  await saved()
  expect(frame.itemSpacing).toBe(27)
  fire('mousemove', { clientX: 490, clientY: 350 })
  fire('mouseup', { button: 0, clientX: 490, clientY: 350 })
  const finished = { ...shape, width: 90 }
  expect(graph.getNode(rectangle.id)).toMatchObject(finished)
  await nextTick()
  await saved()
  const store = createBrowserStore()
  const [design] = await store.list()
  expect(design?.revision).toBe(2)
  const stored = await store.load(design!.id)
  editor.undoAction()
  expect(graph.getNode(rectangle.id)).toBeFalsy()
  expect(frame.itemSpacing).toBe(27)
  editor.undoAction()
  expect(frame.itemSpacing).toBe(8)
  expect(await openFigBytes(editor, stored!.bytes)).toBe(true)
  expect(editor.graph.getNode(frame.id)?.itemSpacing).toBe(27)
  expect(editor.graph.getNode(rectangle.id)).toMatchObject(finished)
})

test.each(['empty', 'typed'])('leaving %s Easy text after autosave keeps the folded Gap and its Undo step', async words => {
  await useRealKeyboard()
  const { editor, frame, graph, button, win, root, foldGap, saved } = spacingDesign()
  await foldGap(899)
  win.keydown(button('Elements')!, 't', 'KeyT')
  expect(editor.state.activeTool).toBe('TEXT')
  const stage = findAll(root, node => node.class === 'canvas-stage')[0]!
  for (const type of ['mousedown', 'mouseup']) {
    const event = Object.assign(new Event(type), { button: 0, clientX: 100, clientY: 100 })
    ;(stage[`__ev_${type}`] as EventListener)(event)
  }
  const text = editor.state.editingTextId!
  expect(graph.getNode(text)).toMatchObject({ type: 'TEXT', text: '' })
  if (words === 'typed') type(editor, graph.getNode(text)!, 'Hello')
  await saved()
  expect(frame.itemSpacing).toBe(27)
  if (words === 'typed') type(editor, graph.getNode(text)!, 'Hello again')
  editor.commitTextEdit()
  if (words === 'empty') expect(graph.getNode(text)).toBeFalsy()
  else expect(graph.getNode(text)?.text).toBe('Hello again')
  expect(frame.itemSpacing).toBe(27)
  await nextTick()
  await saved()
  const store = createBrowserStore()
  const [design] = await store.list()
  expect(design?.revision).toBe(2)
  const stored = await store.load(design!.id)
  if (words === 'typed') {
    expect(editor.undo.peekUndo()?.label).toBe('Add text')
    editor.undoAction()
    expect(graph.getNode(text)).toBeFalsy()
    expect(frame.itemSpacing).toBe(27)
  }
  expect(editor.undo.peekUndo()?.label).toBe('Gap 27 px')
  editor.undoAction()
  expect(frame.itemSpacing).toBe(8)
  expect(await openFigBytes(editor, stored!.bytes)).toBe(true)
  expect(editor.graph.getNode(frame.id)?.itemSpacing).toBe(27)
  if (words === 'empty') expect(editor.graph.getNode(text)).toBeFalsy()
  else expect(editor.graph.getNode(text)?.text).toBe('Hello again')
})

test('autosaving a folded Gap does not take over a live property preview', async () => {
  const { editor, frame, graph, page, foldGap, saved } = spacingDesign()
  const other = graph.createNode('RECTANGLE', page.id, box('Other'))
  await foldGap()
  const preview = editor.beginNodePreview('Opacity')
  preview.update(other.id, { opacity: 0.5 })
  expect(other.opacity).toBe(0.5)
  await saved()
  expect(frame.itemSpacing).toBe(27)
  expect(preview.closed).toBe(false)
  preview.commit()
  expect(other.opacity).toBe(0.5)
  editor.undoAction()
  expect(other.opacity).toBe(1)
  expect(frame.itemSpacing).toBe(27)
})

test.each(['Layers', 'shortcut'])('locking via %s keeps the folded Gap before the lock and preserves Redo after autosave', async via => {
  await useRealKeyboard()
  const { editor, frame, button, click, win, foldGap, saved } = spacingDesign()
  await foldGap()
  if (via === 'Layers') click(button('Lock Bring'))
  else win.keydown(button('Properties')!, 'l', 'KeyL', { ctrlKey: true, shiftKey: true })
  const label = via === 'Layers' ? 'Lock layer' : 'Toggle lock'
  expect(frame.locked).toBe(true)
  expect(frame.itemSpacing).toBe(27)
  editor.undoAction()
  expect(frame.locked).toBe(false)
  expect(editor.undo.peekRedo()?.label).toBe(label)
  await saved()
  expect(frame.itemSpacing).toBe(27)
  expect(editor.undo.peekRedo()?.label).toBe(label)
  editor.redoAction()
  expect(frame.locked).toBe(true)
  editor.undoAction()
  editor.undoAction()
  expect(frame).toMatchObject({ locked: false, itemSpacing: 8 })
})

test('Cut takes the same folded Gap to Paste and Undo Delete', async () => {
  const { editor, graph, frame, foldGap, win } = spacingDesign()
  await foldGap()
  vi.spyOn(console, 'warn').mockImplementation(() => {}) // Only the local clipboard is available.
  const data = clipboard()
  expect(win.clipboard('cut', data).defaultPrevented).toBe(true)
  expect(graph.getNode(frame.id)).toBeFalsy()
  expect(win.clipboard('paste', data).defaultPrevented).toBe(true)
  await vi.waitFor(() => expect(editor.undo.peekUndo()?.label).toBe('Paste'), { timeout: 10_000 })
  expect(editor.getSelectedNode()?.itemSpacing).toBe(27)
  editor.undoAction()
  editor.undoAction()
  expect(graph.getNode(frame.id)?.itemSpacing).toBe(27)
  editor.undoAction()
  expect(graph.getNode(frame.id)?.itemSpacing).toBe(8)
})

test('undoing Delete restores the frame with its folded Gap and leaves Delete available to Redo', async () => {
  await useRealKeyboard()
  const { editor, graph, frame, foldGap, win, button } = spacingDesign()
  await foldGap()
  win.keydown(button('Properties')!, 'Delete')
  expect(graph.getNode(frame.id)).toBeFalsy()
  editor.undoAction()
  expect(graph.getNode(frame.id)?.itemSpacing).toBe(27)
  expect(editor.undo.peekRedo()?.label).toBe('Delete')
  editor.undoAction()
  expect(graph.getNode(frame.id)?.itemSpacing).toBe(8)
})

test('Download includes the folded Gap in the editable file before autosave', async () => {
  const { editor, frame, button, click, foldGap, root } = spacingDesign()
  const download = vi.spyOn(downloads, 'triggerBrowserDownload').mockImplementation(() => {})
  const { prefs } = downloads.downloadChoices(1)
  const previous = prefs.format
  onTestFinished(() => { prefs.format = previous })
  prefs.format = 'fig'
  await foldGap()
  click(button('Download'))
  await nextTick()
  const form = findAll(root, n => n.tag === 'form' && n.parent?.open === true)[0]!
  expect(textContent(form)).toContain('Whole editable file')
  await (form.onSubmit as Function)({ preventDefault() {} })
  expect(download).toHaveBeenCalledOnce()
  expect(await openFigBytes(editor, download.mock.calls[0]![0] as Uint8Array)).toBe(true)
  expect(editor.graph.getNode(frame.id)?.itemSpacing).toBe(27)
})

test.each(['cancelled', 'still focused'])('Ctrl+S during export saves the requested Gap when the next draft is %s', async next => {
  const { editor, frame, button, click, input, win, field, save, saved } = spacingDesign()
  const hold = Promise.withResolvers<void>()
  onTestFinished(() => hold.resolve())
  const write = captureFile().mockReturnValueOnce(hold.promise)
  await nextTick()
  click(button('Save as file'))
  await vi.waitFor(() => expect(write).toHaveBeenCalledOnce(), { timeout: 10_000 })
  input('Gap', '27').focus()
  expect(save().defaultPrevented).toBe(true)
  const gap = input('Gap', '35')
  if (next === 'cancelled') win.keydown(gap, 'Escape')
  hold.resolve()
  await saved()
  expect(frame.itemSpacing).toBe(27)
  expect(Number(field('Gap').value)).toBe(next === 'cancelled' ? 27 : 35)
  const store = createBrowserStore()
  const [design] = await store.list()
  const stored = await store.load(design!.id)
  expect(await openFigBytes(editor, stored!.bytes)).toBe(true)
  expect(editor.graph.getNode(frame.id)?.itemSpacing).toBe(27)
})

test('renaming a design autosaves the folded Gap with the title', async () => {
  const { editor, frame, input, foldGap, saved } = spacingDesign()
  await foldGap()
  input('Design title', 'Renamed')
  await saved()
  const store = createBrowserStore()
  const [design] = await store.list()
  expect(design?.name).toBe('Renamed')
  const stored = await store.load(design!.id)
  expect(await openFigBytes(editor, stored!.bytes)).toBe(true)
  expect(editor.graph.getNode(frame.id)?.itemSpacing).toBe(27)
})

test('autosave keeps a folded Gap while another frame’s Gap is still being typed', async () => {
  const { editor, graph, page, frame, win, input, field, foldGap, saved } = spacingDesign()
  const other = graph.createNode('FRAME', page.id, { ...flow, itemSpacing: 20 })
  await foldGap()
  input('Design title', 'Renamed')
  editor.select([other.id])
  win.dispatchResize(1280, 900)
  await nextTick()
  input('Gap', '35').focus()
  await saved()
  expect(field('Gap').value).toBe('35')
  expect(other.itemSpacing).toBe(20)
  expect(frame.itemSpacing).toBe(27)
})

test('a folded Gap entered after the first snapshot survives the late save under the same id', async () => {
  const { editor, frame, save, foldGap, saved } = spacingDesign()
  await nextTick()
  const serialize = vi.spyOn(engine, 'serializeDocument').mockImplementationOnce(async source => {
    const bytes = await serializeDocument(source)
    await foldGap()
    return bytes
  })
  save()
  await saved()
  expect(serialize).toHaveBeenCalledTimes(2)
  const store = createBrowserStore()
  const designs = await store.list()
  expect(designs).toMatchObject([{ revision: 2 }])
  const stored = await store.load(designs[0]!.id)
  expect(frame.itemSpacing).toBe(27)
  editor.undoAction()
  expect(frame.itemSpacing).toBe(8)
  expect(await openFigBytes(editor, stored!.bytes)).toBe(true)
  expect(editor.graph.getNode(frame.id)?.itemSpacing).toBe(27)
})

test.each(['Open', 'pagehide', 'autosave'])('%s keeps a folded Gap even when the rest of the design is already saved', async action => {
  const { editor, frame, win, field, root, foldGap, save, saved } = spacingDesign()
  await nextTick()
  save()
  await saved()
  const store = createBrowserStore()
  const [original] = await store.list()
  await foldGap()
  if (action === 'Open') {
    const file = new File([new Uint8Array(await serializeDocument(editor))], 'Other.fig')
    ;(field('Open design').onChange as Function)({ target: { files: [file] } })
    await vi.waitFor(() => expect(field('Design title').value).toBe('Other'), { timeout: 10_000 })
  } else if (action === 'pagehide') {
    win.press('pagehide')
    await nextTick()
    expect(frame.itemSpacing).toBe(27)
  } else {
    expect(textContent(root)).toContain('Unsaved changes')
  }
  await saved()
  if (action === 'Open') expect(editor.graph.getNode(frame.id)?.itemSpacing).toBe(8)
  const stored = await store.load(original!.id)
  expect(stored?.meta.revision).toBe(original!.revision + 1)
  expect(await openFigBytes(editor, stored!.bytes)).toBe(true)
  expect(editor.graph.getNode(frame.id)?.itemSpacing).toBe(27)
})

test.each(['storage warning', 'export Retry'])('the %s saves the folded Gap in the exported file', async source => {
  const { editor, frame, button, click, root, foldGap, save, saved } = spacingDesign()
  const write = captureFile()
  await nextTick()
  const warningButton = () => findAll(root, n => n.parent?.class === 'shell-notice' && textContent(n) === 'Save as file')[0]
  if (source === 'storage warning') {
    save()
    await saved()
    expect(warningButton()).toBeTruthy()
  } else {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    write.mockRejectedValueOnce(new Error('Disk full'))
    click(button('Save as file'))
    await vi.waitFor(() => expect(button('Retry')).toBeTruthy(), { timeout: 10_000 })
  }
  await foldGap()
  click(source === 'storage warning' ? warningButton() : button('Retry'))
  await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(source === 'storage warning' ? 1 : 2), { timeout: 10_000 })
  expect(await openFigBytes(editor, write.mock.lastCall![0])).toBe(true)
  expect(editor.graph.getNode(frame.id)?.itemSpacing).toBe(27)
})

test.each(['before', 'after'])('Undo and Redo show the frame’s page %s saving its folded Gap from another page', async when => {
  if (when === 'before') {
    vi.useFakeTimers() // Keep autosave behind the page switch.
    onTestFinished(() => vi.useRealTimers())
  }
  const { editor, graph, page, frame, foldGap, save, saved } = spacingDesign()
  const second = graph.addPage('Page 2')
  await foldGap()
  key('page-after')
  await shows(editor, second.id)
  if (when === 'after') {
    save()
    await saved()
    expect(frame.itemSpacing).toBe(27)
  } else expect(frame.itemSpacing).toBe(8)
  expect(editor.state.currentPageId).toBe(second.id)
  editor.undoAction()
  expect(frame.itemSpacing).toBe(8)
  expect(editor.state.currentPageId).toBe(page.id)
  key('page-after')
  await shows(editor, second.id)
  editor.redoAction()
  expect(frame.itemSpacing).toBe(27)
  expect(editor.state.currentPageId).toBe(page.id)
})

function refuseSpacingOnce(editor: Editor) {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const start = editor.beginNodePreview
  vi.spyOn(editor, 'beginNodePreview').mockImplementationOnce(label => {
    const preview = start(label)
    preview.commit = () => { throw Error('private name') }
    return preview
  })
  return log
}

test.each(['Scale', 'Lock', 'Cut'])('a refused folded Gap stops %s and can be retried', async action => {
  const { editor, frame, button, root, click, win, foldGap, saved } = spacingDesign()
  const fire = canvasInput(editor, root)
  await nextTick()
  if (action === 'Scale') click(button('Scale'))
  await foldGap()
  refuseSpacingOnce(editor)
  if (action === 'Scale') {
    expect(editor.state.activeTool).toBe('SCALE')
    fire('mousedown', { button: 0, detail: 1, clientX: 300, clientY: 240 })
    fire('mousemove', { clientX: 600, clientY: 480 })
    fire('mouseup', { button: 0, clientX: 600, clientY: 480 })
  } else if (action === 'Lock') click(button('Lock Bring'))
  else {
    const data = clipboard()
    win.clipboard('cut', data)
    expect(data.held).toEqual({})
  }
  await nextTick()
  expect(editor.graph.getNode(frame.id)).toMatchObject({ width: 300, itemSpacing: 8, locked: false })
  expect(textContent(root)).toContain('Couldn’t change the spacing.')
  click(button('Retry'))
  await saved()
  expect(frame.itemSpacing).toBe(27)
})

test('a refused folded Gap leaves the earlier Undo step alone and Retry undoes just the Gap', async () => {
  const { editor, frame, button, root, click, foldGap } = spacingDesign()
  editor.updateNodeWithUndo(frame.id, { x: 50 }, 'Move')
  await foldGap()
  refuseSpacingOnce(editor)
  click(button('Undo'))
  await nextTick()
  expect(frame).toMatchObject({ x: 50, itemSpacing: 8 })
  expect(textContent(root)).toContain('Couldn’t change the spacing.')
  click(button('Retry'))
  expect(editor.undo.peekUndo()?.label).toBe('Move')
  expect(editor.undo.peekRedo()?.label).toBe('Gap 27 px')
})

test('a refused folded Gap stops Download and shows why', async () => {
  const { editor, frame, button, root, click, foldGap } = spacingDesign()
  await foldGap()
  refuseSpacingOnce(editor)
  click(button('Download'))
  await nextTick()
  expect(textContent(root)).toContain('Couldn’t change the spacing.')
  expect(findAll(root, n => n.class === 'download')[0]?.disabled).toBe(true)
  expect(frame.itemSpacing).toBe(8)
})

test.each(['browser', 'file'])('a refused folded Gap stops the %s save and offers Retry in the toolbar', async target => {
  const { editor, frame, button, root, click, foldGap, save, saved } = spacingDesign()
  const write = captureFile()
  await foldGap()
  const log = refuseSpacingOnce(editor)
  if (target === 'browser') save()
  else click(button('Save as file'))
  const toolbar = findAll(root, n => n.class === 'file-controls')[0]!
  await vi.waitFor(() => expect(textContent(root)).toMatch(/Retry|Saved in this browser|File saved\./), { timeout: 10_000 })
  expect(textContent(toolbar)).toContain('Couldn’t change the spacing.')
  expect(log.mock.calls).toEqual([['design.designer.action_failed']])
  expect(frame.itemSpacing).toBe(8)
  expect(write).not.toHaveBeenCalled()
  expect(await createBrowserStore().list()).toEqual([])
  click(button('Retry'))
  if (target === 'browser') await saved()
  else await vi.waitFor(() => expect(write).toHaveBeenCalledOnce(), { timeout: 10_000 })
  expect(frame.itemSpacing).toBe(27)
})

test.each(['controls', 'graph'])('Save as file skips invalid padding and respects the spacing when the %s locked the frame', async source => {
  const { graph, page, editor, win, input, spacing, click, button, root } = designerDocks()
  const write = captureFile()
  const locked = graph.createNode('FRAME', page.id, flow)
  const frame = graph.createNode('FRAME', page.id, flow)
  editor.select([locked.id])
  await nextTick()
  input('Gap', '50').focus()
  win.dispatchResize(1279, 900)
  await nextTick()
  // The controls can keep drafts before locking. Once locked, Save may no longer apply them.
  if (source === 'controls') editor.toggleNodeLock(locked.id)
  else graph.updateNode(locked.id, { locked: true })
  expect(locked.locked).toBe(true)
  editor.select([frame.id])
  win.dispatchResize(1280, 900)
  await nextTick()
  spacing('Padding top', '-1')
  input('Gap', '27').focus()
  await nextTick()
  expect(textContent(root)).toContain('Use zero or more pixels.')
  win.dispatchResize(1279, 900)
  await nextTick()
  expect(frame.itemSpacing).toBe(8)
  click(button('Save as file'))
  await vi.waitFor(() => expect(textContent(root)).toContain('File saved.'), { timeout: 10_000 })
  expect(await openFigBytes(editor, write.mock.calls[0]![0])).toBe(true)
  expect(editor.graph.getNode(locked.id)?.itemSpacing).toBe(source === 'controls' ? 50 : 8)
  expect(editor.graph.getNode(frame.id)).toMatchObject({ itemSpacing: 27, paddingTop: 1 })
})

test('selecting another layer commits the restored Gap to the original frame without refocusing it', async () => {
  const { graph, page, editor, win, field, input, click, button, row } = designerDocks()
  const frame = graph.createNode('FRAME', page.id, flow)
  const other = graph.createNode('FRAME', page.id, { ...flow, name: 'Other', itemSpacing: 20 })
  editor.select([frame.id])
  await nextTick()
  input('Gap', '27').focus()
  expect(field('Gap').value).toBe('27')
  win.dispatchResize(1279, 900)
  await nextTick()
  expect(field('Gap')).toBeUndefined()
  click(button('Properties'))
  await nextTick()
  await nextTick()
  expect(field('Gap').value).toBe('27')
  expect(frame.itemSpacing).toBe(8)
  click(row(other.name))
  await nextTick()
  expect(editor.getSelectedNode()?.id).toBe(other.id)
  expect(other.itemSpacing).toBe(20)
  expect(frame.itemSpacing).toBe(27)
  expect(editor.undo.peekUndo()?.label).toBe('Gap 27 px')
  editor.undoAction()
  expect(frame.itemSpacing).toBe(8)
})

test('folding Properties on resize keeps a spacing draft with its frame until blur', async () => {
  const { editor, graph, page, root, win, button, click, field, input } = designerDocks()
  const frame = graph.createNode('FRAME', page.id, flow)
  editor.select([frame.id])
  await nextTick()
  const panel = findAll(root, node => node.id === 'designer-properties')[0]!
  panel.matches = (selector: string) => selector === ':focus-within'
  const gap = input('Gap', '27')
  expect(gap.value).toBe('27')
  win.dispatchResize(1279, 900)
  await nextTick()
  expect(field('Gap')).toBeUndefined()
  // Some browsers also send blur when the focused input is removed.
  ;(gap.onBlur as Function)()
  expect(frame.itemSpacing).toBe(8)
  await nextTick()
  expect(button('Properties')!.focus).toHaveBeenCalled()
  click(button('Properties'))
  await nextTick()
  expect(field('Gap').value).toBe('27')
  ;(field('Gap').onBlur as Function)()
  expect(frame.itemSpacing).toBe(27)
  editor.undoAction()
  expect(frame.itemSpacing).toBe(8)
})

test('a saved flex frame found while typing reflows, undoes by value and reopens with the new spacing', async () => {
  const { graph, page, editor, button, click, search, field, spacing, row } = designerDocks()
  const original = graph.createNode('FRAME', page.id, flow)
  graph.createNode('RECTANGLE', original.id, { ...box('First', 4), y: 1 })
  graph.createNode('RECTANGLE', original.id, { ...box('Second', 52), y: 1 })
  graph.createNode('TEXT', page.id, { ...box('Words'), text: 'Before' })
  await nextTick()
  await search('bring', 'Frames')
  expect(field('Layer name')).toBeTruthy()
  const reopen = async () => {
    expect(await openFigBytes(editor, await serializeDocument(editor))).toBe(true)
    await nextTick()
    return editor.graph.getChildren(editor.state.currentPageId)
  }
  const [frame, words] = await reopen()
  expect(field('Layer name')).toBeUndefined()
  await search('bring', 'Frames')
  editor.select([words!.id]); editor.startTextEditing(words!.id)
  type(editor, words!, 'Kept')
  expect(editor.state.editingTextId).toBe(words!.id)
  click(row('Bring'))
  await nextTick()
  expect(editor.state.editingTextId).toBeNull()
  expect(words!.text).toBe('Kept')
  expect(['Top', 'Right', 'Bottom', 'Left'].map(side => Number(field('Padding ' + side.toLowerCase()).value))).toEqual([1, 2, 3, 4])
  const [, second] = editor.graph.getChildren(frame!.id)
  const before = { x: second!.x, y: second!.y }
  click(button('Vertical'))
  await nextTick()
  expect(frame).toMatchObject({ layoutMode: 'VERTICAL', layoutDirection: 'LTR' })
  expect(second).toMatchObject({ x: 4, y: 49 })
  expect(editor.undo.peekUndo()?.label).toBe('Direction Vertical')
  editor.undoAction()
  expect(second).toMatchObject(before)
  expect(frame!.layoutMode).toBe('HORIZONTAL')
  editor.redoAction()
  await nextTick()
  spacing('Gap', '16')
  expect(second!.y).toBe(57)
  expect(editor.undo.peekUndo()?.label).toBe('Gap 16 px')
  editor.undoAction()
  expect(second!.y).toBe(49)
  editor.redoAction()
  await nextTick()
  const step = editor.undo.peekUndo()
  spacing('Gap', '16')
  click(button('Vertical'))
  expect(editor.undo.peekUndo()).toBe(step)
  for (const [label, value] of [['top', '7'], ['right', '8.5'], ['bottom', '9'], ['left', '10']] as const) {
    spacing('Padding ' + label, value)
    expect(editor.undo.peekUndo()?.label).toBe('Padding ' + label + ' ' + value + ' px')
    await nextTick()
  }
  expect(second).toMatchObject({ x: 10, y: 63 })
  click(button('Bottom left'))
  await nextTick()
  expect(second).toMatchObject({ x: 10, y: 191 })
  editor.undoAction()
  expect(second).toMatchObject({ x: 10, y: 63 })
  editor.redoAction()
  expect(second).toMatchObject({ x: 10, y: 191 })
  const saved = await reopen()
  expect(saved[0]).toMatchObject({ layoutMode: 'VERTICAL', itemSpacing: 16, paddingTop: 7, paddingRight: 8.5, paddingBottom: 9, paddingLeft: 10 })
  expect(saved[0]!.primaryAxisAlign).toBe('MAX')
  expect(saved[1]!.text).toBe('Kept')
})

test.each(['HORIZONTAL', 'VERTICAL'] as const)('Top right uses physical edges in a %s frame inheriting RTL', async layoutMode => {
  const { graph, page, editor, button, click } = designerDocks()
  const parent = graph.createNode('FRAME', page.id, { layoutDirection: 'RTL' })
  const frame = graph.createNode('FRAME', parent.id, { ...flow, layoutMode, layoutDirection: 'AUTO', primaryAxisAlign: 'CENTER' })
  const child = graph.createNode('RECTANGLE', frame.id, box('Child'))
  editor.select([frame.id])
  await nextTick()
  click(button('Top right'))
  await nextTick()
  expect(child).toMatchObject({ x: 258, y: 1 })
  expect(button('Top right')!['aria-pressed']).toBe(true)
  click(button('Top left'))
  await nextTick()
  expect(child).toMatchObject({ x: 4, y: 1 })
  expect(button('Top left')!['aria-pressed']).toBe(true)
})

test('alignment follows both axes, preserves RTL and wrapping, and replaces Space between', async () => {
  const { graph, page, editor, button, click, field, root } = designerDocks()
  const frame = graph.createNode('FRAME', page.id, { ...flow, layoutDirection: 'RTL', layoutWrap: 'WRAP', counterAxisAlign: 'BASELINE' })
  const child = graph.createNode('RECTANGLE', frame.id, box('Child'))
  editor.select([frame.id])
  await nextTick()
  expect(textContent(root)).toContain('Baseline')
  click(button('Top right'))
  await nextTick()
  expect(child).toMatchObject({ x: 258, y: 1 })
  expect(frame).toMatchObject({ primaryAxisAlign: 'MIN', counterAxisAlign: 'MIN' })
  expect(button('Top right')!['aria-pressed']).toBe(true)
  click(button('Space between'))
  await nextTick()
  expect(frame.primaryAxisAlign).toBe('SPACE_BETWEEN')
  expect(field('Gap').disabled).toBe(true)
  expect(textContent(root)).toContain('Choose an alignment or turn off Space between to set a gap.')
  click(button('Space between'))
  await nextTick()
  expect(frame.primaryAxisAlign).toBe('MIN')
  click(button('Vertical'))
  await nextTick()
  click(button('Space between'))
  await nextTick()
  click(button('Top right'))
  await nextTick()
  expect(field('Gap').disabled).toBe(false)
  expect(child).toMatchObject({ x: 258, y: 1 })
  expect(frame).toMatchObject({ primaryAxisAlign: 'MIN', counterAxisAlign: 'MIN', layoutDirection: 'RTL', layoutWrap: 'WRAP', primaryAxisSizing: 'FIXED', counterAxisSizing: 'FIXED' })
  expect(editor.undo.peekUndo()?.label).toBe('Alignment Top right')
  editor.undoAction()
  expect(frame.primaryAxisAlign).toBe('SPACE_BETWEEN')
})

test('spacing validates each field, cancels one draft, and undoes only its own variable binding', async () => {
  const { graph, page, editor, spacing, field, root, input } = designerDocks()
  const frame = graph.createNode('FRAME', page.id, flow)
  const collection = graph.createCollection('Spacing')
  for (const path of ['itemSpacing', 'paddingTop'] as const) editor.bindVariable(frame.id, path, graph.createVariable(path, 'FLOAT', collection.id, flow[path]).id)
  const bound = structuredClone(frame.boundVariables)
  editor.select([frame.id])
  await nextTick()
  expect(field('Gap')).toBeTruthy()
  const step = editor.undo.peekUndo()
  spacing('Gap', '')
  spacing('Padding top', '-1')
  await nextTick()
  expect(textContent(root)).toContain('Enter a gap in pixels.')
  expect(textContent(root)).toContain('Use zero or more pixels.')
  expect(editor.undo.peekUndo()).toBe(step)
  const padding = field('Padding top')
  ;(padding.onKeydown as Function)({ key: 'Escape', target: padding, stopPropagation() {}, preventDefault() {} })
  await nextTick()
  expect(Number(padding.value)).toBe(1)
  expect(padding['aria-invalid']).toBe(false)
  expect(field('Gap')['aria-invalid']).toBe(true)
  const gap = input('Gap', '-3.5')
  gap.blur = () => (gap.onBlur as Function)({ target: gap })
  ;(gap.onKeydown as Function)({ key: 'Enter', target: gap, stopPropagation() {}, preventDefault() {} })
  await nextTick()
  expect(frame.itemSpacing).toBe(-3.5)
  expect(Object.keys(frame.boundVariables)).toEqual(['paddingTop'])
  editor.undoAction()
  expect(frame.boundVariables).toEqual(bound)
  expect(frame.itemSpacing).toBe(8)
  editor.redoAction()
  expect(frame.itemSpacing).toBe(-3.5)
})

test.each(['update', 'commit', 'unbound commit'])('a refused spacing preview %s restores the old value and reports only a fixed event', async failure => {
  const { graph, page, editor, spacing, field, root } = designerDocks()
  const frame = graph.createNode('FRAME', page.id, flow)
  if (failure !== 'unbound commit') editor.bindVariable(frame.id, 'itemSpacing', graph.createVariable('Gap', 'FLOAT', graph.createCollection('Size').id, 8).id)
  editor.select([frame.id])
  await nextTick()
  expect(field('Gap')).toBeTruthy()
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const start = editor.beginNodePreview
  vi.spyOn(editor, 'beginNodePreview').mockImplementationOnce(label => {
    const preview = start(label)
    const update = preview.update
    const fail = () => { throw Error('private name') }
    if (failure !== 'update') preview.commit = fail
    else preview.update = (id, change) => { update(id, change); fail() }
    return preview
  })
  const step = editor.undo.peekUndo()
  spacing('Gap', '99')
  await nextTick()
  expect(frame.itemSpacing).toBe(8)
  if (failure !== 'unbound commit') expect(frame.boundVariables).toHaveProperty('itemSpacing')
  expect(editor.undo.peekUndo()).toBe(step)
  expect(textContent(root)).toContain('Couldn’t change the spacing. Try again.')
  expect(field('Gap')['aria-invalid']).toBe(true)
  expect(field('Gap').value).toBe('99')
  expect(log.mock.calls).toEqual([['design.designer.action_failed']])
  spacing('Gap', '10')
  expect(frame.itemSpacing).toBe(10)
})

test('frame controls respect parent locks, grid, mixed selection, folded Properties and phone Easy', async () => {
  const { editor, graph, page, win, field, button, click } = designerDocks()
  const parent = graph.createNode('FRAME', page.id, box('Parent'))
  const frame = graph.createNode('FRAME', parent.id, flow)
  const grid = graph.createNode('FRAME', page.id, { layoutMode: 'GRID' })
  editor.select([frame.id])
  await nextTick()
  expect(button('Search')).toBeTruthy()
  expect(field('Gap')).toBeTruthy()
  editor.toggleNodeLock(parent.id)
  click(button('Vertical'))
  expect(frame.layoutMode).toBe('HORIZONTAL')
  editor.toggleNodeLock(parent.id)
  editor.setReadOnly(true)
  await nextTick()
  click(button('Vertical'))
  expect(frame.layoutMode).toBe('HORIZONTAL')
  editor.setReadOnly(false)
  editor.select([frame.id, grid.id])
  await nextTick()
  expect(field('Gap')).toBeUndefined()
  editor.select([grid.id])
  await nextTick()
  expect(field('Gap')).toBeUndefined()
  expect(grid.layoutMode).toBe('GRID')
  editor.select([frame.id])
  await nextTick()
  expect(field('Gap')).toBeTruthy()
  win.dispatchResize(900, 900)
  await nextTick()
  expect(field('Gap')).toBeUndefined()
  expect(button('Search')).toBeTruthy()
  click(button('Properties'))
  await nextTick()
  expect(field('Gap')).toBeTruthy()
  win.dispatchResize(320, 640)
  await nextTick()
  expect(field('Gap')).toBeUndefined()
  expect(button('Search')).toBeUndefined()
  win.dispatchResize(1280, 900)
  await nextTick()
  expect(field('Gap')).toBeTruthy()
  expect(button('Search')).toBeTruthy()
})

test('Layers search reads deep descendants only for active filters, reusing them while typing', async () => {
  const { editor, graph, page, click, button, input, names } = designerDocks()
  // A hidden parent also keeps page bounds from needing the grandchild on a render.
  const outer = graph.createNode('FRAME', page.id, { ...box('Outside'), visible: false })
  const group = graph.createNode('GROUP', outer.id, box('Inside'))
  const deep = graph.createNode('TEXT', group.id, box('Deep'))
  await nextTick()
  const read = vi.spyOn(graph, 'getNode')
  click(button('Search'))
  await nextTick()
  const reads = () => read.mock.calls.filter(([id]) => id === deep.id).length
  const empty = reads()
  expect(empty).toBe(0)
  input('Layer name', 'none')
  await nextTick()
  expect(reads()).toBeGreaterThan(empty)
  const first = reads()
  input('Layer name', 'none here')
  await nextTick()
  expect(reads()).toBe(first)
  input('Layer name', 'deep')
  await nextTick()
  expect(names()).toEqual(['Deep'])
  click(button('Search'))
  await nextTick()
  const closed = reads()
  editor.requestRender()
  await nextTick()
  expect(reads()).toBe(closed)
  expect(names()).toEqual(['Outside'])
})

test('a spacing draft cannot follow selection to a different frame before blur', async () => {
  const { editor, graph, page, field, input } = designerDocks()
  const a = graph.createNode('FRAME', page.id, flow)
  const b = graph.createNode('FRAME', page.id, { ...flow, itemSpacing: 20 })
  editor.select([a.id])
  await nextTick()
  expect(field('Gap')).toBeTruthy()
  const gap = input('Gap', '60')
  editor.select([b.id])
  ;(gap.onBlur as Function)({ target: gap })
  await nextTick()
  expect(b.itemSpacing).toBe(20)
  expect(Number(field('Gap').value)).toBe(20)
})
