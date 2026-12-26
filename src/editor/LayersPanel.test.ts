// @vitest-environment vue-client
import { createRenderer, effectScope, h, nextTick, shallowRef } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { createStagePair } from '../../tests/helpers/stage-pair.ts'
import { createDesignEditor, provideEditor, useCanvasInput, type Editor } from '../engine/index.ts'
import { startText } from '../engine/easy.ts'
import { installEasyInput } from './easy-input.ts'
import { switchFocus } from './focus.ts'
import { createViewController } from './view.ts'
import LayersButton from './LayersButton.vue'

type KeyHandler = (event: Partial<KeyboardEvent>) => void
type Node = {
  tag?: string
  text?: string
  childNodes: Node[]
  parent?: Node
  focus?: () => void
  onClick?: (event: { shiftKey: boolean }) => void
  onKeydown?: KeyHandler | KeyHandler[]
  [key: string]: unknown
}

function findAll(node: Node, tag: string): Node[] {
  return node.tag === tag ? [node] : node.childNodes.flatMap(child => findAll(child, tag))
}

function text(node: Node): string {
  return (node.text ?? '') + node.childNodes.map(text).join('')
}

async function click(button: Node, options = { shiftKey: false }) {
  button.onClick!(options)
  await nextTick()
}

function press(node: Node, key: string, options = { shiftKey: false }) {
  const event = { key, ...options, preventDefault: vi.fn(), stopPropagation: vi.fn() }
  const handlers = node.onKeydown!
  for (const handle of Array.isArray(handlers) ? handlers : [handlers]) handle(event)
}

function mount() {
  const { editor, graph, page } = createDesignEditor()
  const bar: Node = { childNodes: [] }
  const dock: Node = { childNodes: [] }
  const renderer = createRenderer<Node, Node>({
    querySelector: selector => selector === '#left-panel' ? dock : null,
    createElement(tag) {
      const node: Node = {
        tag, childNodes: [], focus: vi.fn(),
        get children() { return this.childNodes.filter(child => child.tag) },
      }
      node.querySelector = (tag: string) => findAll(node, tag)[0]
      return node
    },
    patchProp(node, key, _, value) {
      node[key] = value
    },
    createText: text => ({ text, childNodes: [] }),
    createComment: () => ({ childNodes: [] }),
    setText(node, text) { node.text = text },
    setElementText(node, text) { node.text = text },
    insert(child, parent, anchor) {
      const siblings = parent.childNodes
      if (siblings.includes(child)) siblings.splice(siblings.indexOf(child), 1)
      siblings.splice(anchor ? siblings.indexOf(anchor) : siblings.length, 0, child)
      child.parent = parent
    },
    remove(child) {
      const siblings = child.parent!.childNodes
      siblings.splice(siblings.indexOf(child), 1)
    },
    parentNode: node => node.parent ?? null,
    nextSibling(node) {
      const siblings = node.parent?.childNodes
      return siblings?.[siblings.indexOf(node) + 1] ?? null
    },
  })
  const app = renderer.createApp({
    setup() {
      provideEditor(editor)
      return () => h(LayersButton)
    },
  })
  app.mount(bar)
  onTestFinished(() => { app.unmount(); editor.dispose(); vi.restoreAllMocks() })
  const opener = findAll(bar, 'button')[0]!
  const button = (label: string) => findAll(dock, 'button').find(node =>
    node['aria-label'] === label || node.title === label || text(node) === label)!
  return { editor, graph, page, dock, opener, button }
}

function mountWithText() {
  const panel = mount()
  const { editor } = panel
  const [kit, renderer] = [{}, {}] as Parameters<typeof editor.setCanvasKit>
  editor.setCanvasKit(kit, renderer)
  editor.removeCanvasRenderer(renderer)
  return panel
}

test('rows follow stacking order, arrow keys move focus and Shift adds or removes obscured layers', async () => {
  const { editor, graph, page, dock, opener, button } = mount()
  const headline = graph.createNode('TEXT', page.id, { name: 'Headline' })
  const cover = graph.createNode('RECTANGLE', page.id, { name: 'Cover' })
  await click(opener)
  expect(findAll(dock, 'li').map(text)).toEqual(['CoverShape', 'HeadlineText'])
  press(button('Cover'), 'ArrowDown')
  expect(button('Headline').focus).toHaveBeenCalled()
  press(button('Headline'), 'ArrowUp')
  expect(button('Cover').focus).toHaveBeenCalled()
  await click(button('Headline'))
  expect([...editor.state.selectedIds]).toEqual([headline.id])
  expect(button('Headline')['aria-pressed']).toBe(true)
  await click(button('Cover'), { shiftKey: true })
  expect([...editor.state.selectedIds]).toEqual([headline.id, cover.id])
  await click(button('Headline'), { shiftKey: true })
  expect([...editor.state.selectedIds]).toEqual([cover.id])
  expect(button('Headline')['aria-pressed']).toBe(false)
  press(button('Headline'), 'Enter', { shiftKey: true })
  expect([...editor.state.selectedIds]).toEqual([cover.id, headline.id])
  press(button('Cover'), ' ', { shiftKey: true })
  expect([...editor.state.selectedIds]).toEqual([headline.id])
})

function installCanvas(editor: Editor) {
  const view = createViewController({ width: 1280, height: 900, storage: null })
  const { stage, canvas, fire } = createStagePair({ left: 0, top: 0, width: 800, height: 600 })
  vi.stubGlobal('window', new EventTarget())
  // The engine turns a touch into a mouse event. Node has only the base Event.
  vi.stubGlobal('MouseEvent', class extends Event {
    constructor(type: string, { bubbles, ...init }: MouseEventInit) { super(type, { bubbles }); Object.assign(this, init, { detail: 1 }) }
  })
  const scope = effectScope()
  const stop = installEasyInput(stage, editor, { enabled: () => view.effective === 'easy', editText: editor.startTextEditing })
  onTestFinished(() => { stop(); scope.stop(); vi.unstubAllGlobals() })
  const noLabel = () => null
  scope.run(() => useCanvasInput(shallowRef(canvas as unknown as HTMLCanvasElement), editor, noLabel, noLabel, noLabel))
  // Without a canvas renderer the engine skips scene hit testing altogether.
  const [kit, renderer] = [{}, {
    zoom: 1, invalidateNodePicture() {}, invalidateVectorPath() {},
    tiledScene: { invalidateNode() {}, invalidateStructure() {} },
  }] as Parameters<typeof editor.setCanvasKit>
  editor.setCanvasKit(kit, renderer)
  return { view, fire }
}

const white = { type: 'SOLID' as const, color: { r: 1, g: 1, b: 1, a: 1 }, opacity: 1, visible: true }

test('a selected locked background lets a click select the shape above it but blocks the one below', async () => {
  const { editor, graph, page, opener, button } = mount()
  graph.createNode('RECTANGLE', page.id, { x: 300, y: 100, width: 100, height: 100, fills: [white] })
  const background = graph.createNode('RECTANGLE', page.id, { name: 'Paper', width: 800, height: 600, fills: [white] })
  const shape = graph.createNode('RECTANGLE', page.id, {
    x: 100, y: 100, width: 100, height: 100, fills: [{ ...white, color: { r: 1, g: 0, b: 0, a: 1 } }],
  })
  await click(opener)
  await click(button('Paper'))
  await click(button('Lock Paper'))
  expect(editor.getSelectedNode()?.id).toBe(background.id)
  const { fire } = installCanvas(editor)
  function clickCanvas(clientX: number) {
    fire('mousedown', { button: 0, detail: 1, clientX, clientY: 150 })
    fire('mouseup', { button: 0, clientX, clientY: 150 })
  }
  clickCanvas(350)
  expect(editor.getSelectedNode()?.id).toBe(background.id)
  clickCanvas(150)
  expect(editor.getSelectedNode()?.id).toBe(shape.id)
})

test.each([
  { input: 'mouse', mode: 'easy', scene: 'plain' },
  { input: 'touch', mode: 'easy', scene: 'plain' },
  { input: 'mouse', mode: 'easy', scene: 'background' },
  { input: 'touch', mode: 'easy', scene: 'background' },
  { input: 'mouse', mode: 'easy', scene: 'mixed selection' },
  { input: 'touch', mode: 'easy', scene: 'mixed selection' },
  { input: 'mouse', mode: 'designer', scene: 'plain' },
  { input: 'right mouse', mode: 'easy', scene: 'plain' },
] as const)('$mode $input drag respects the frame lock and history ($scene)', async ({ input, mode, scene }) => {
  const { editor, graph, page, opener, button } = mount()
  const background = scene === 'plain' ? null : graph.createNode('RECTANGLE', page.id, {
    width: 600, height: 500, fills: [white],
  })
  const frame = graph.createNode('FRAME', page.id, { name: 'Slide', width: 500, height: 400 })
  const child = graph.createNode('RECTANGLE', frame.id, { name: 'Card', x: 50, y: 50, width: 100, height: 100 })
  const shape = scene === 'mixed selection' ? graph.createNode('RECTANGLE', page.id, {
    name: 'Badge', x: 10, y: 10, width: 30, height: 30, fills: [white],
  }) : null
  await click(opener)
  await click(button('Lock Slide'))
  await click(button('Card'))
  if (shape) await click(button('Badge'), { shiftKey: true })
  const selection = new Set(shape ? [child.id, shape.id] : [child.id])
  expect(editor.state.selectedIds).toEqual(selection)
  const { view, fire } = installCanvas(editor)
  const drag = () => {
    if (input === 'touch') {
      const finger = { identifier: 1, clientX: 150, clientY: 150 }
      const moved = { ...finger, clientX: 190, clientY: 190 }
      fire('touchstart', { touches: [finger] })
      fire('touchmove', { touches: [moved] })
      fire('touchend', { touches: [], changedTouches: [moved] })
      return
    }
    const right = input === 'right mouse'
    fire('mousedown', { button: right ? 2 : 0, detail: 1, clientX: 150, clientY: 150 })
    fire('mousemove', { buttons: right ? 2 : 1, clientX: 190, clientY: 190 })
    fire('mouseup', { button: right ? 2 : 0, clientX: 190, clientY: 190 })
  }
  if (background) expect(editor.hitTestAtPoint(150, 150)?.id).toBe(background.id)
  view.choose(mode)
  expect(view.effective).toBe(mode)
  const lockStep = editor.undo.peekUndo()
  drag()
  if (background) expect.soft(background).toMatchObject({ x: 0, y: 0 })
  if (shape) expect.soft(shape).toMatchObject({ x: 10, y: 10, width: 30, height: 30 })
  expect.soft(child).toMatchObject({ x: 50, y: 50, width: 100, height: 100 })
  expect(editor.undo.peekUndo()).toBe(lockStep)
  expect(editor.state.selectedIds).toEqual(selection)

  if (background) {
    // A fresh press away from the selected layer still reaches the canvas.
    fire('mousedown', { button: 0, detail: 1, clientX: 550, clientY: 450 })
    fire('mouseup', { button: 0, clientX: 550, clientY: 450 })
    expect(editor.getSelectedNode()?.id).toBe(background.id)
  }

  view.choose('easy')
  await click(button('Unlock Slide'))
  await click(button('Card'))
  drag()
  expect(child).toMatchObject({ width: 140, height: 140 })
  editor.undoAction()
  expect(child).toMatchObject({ width: 100, height: 100 })
})

test('choosing a caption ends the heading edit before F6 returns focus to the canvas', async () => {
  const { editor, graph, page, opener, button } = mountWithText()
  const heading = graph.createNode('TEXT', page.id, { name: 'Heading', text: 'Title' })
  const caption = graph.createNode('TEXT', page.id, { name: 'Caption' })
  editor.startTextEditing(heading.id)
  expect(editor.textEditor!.isActive).toBe(true)
  await click(opener)
  await click(button('Caption'))
  const focus = vi.fn()
  vi.stubGlobal('document', {
    activeElement: { matches: () => false },
    querySelector: (selector: string) => ({ focus: () => focus(selector) }),
  })
  onTestFinished(() => vi.unstubAllGlobals())
  switchFocus(editor)
  expect(focus).toHaveBeenCalledWith('.canvas-stage canvas')
  expect(editor.getSelectedNode()?.id).toBe(caption.id)
  expect(editor.state.editingTextId).toBeNull()
  expect(editor.textEditor!.isActive).toBe(false)
})

test('leaving an empty text draft through its own row does not select a discarded layer', async () => {
  const { editor, graph, dock, opener, button } = mountWithText()
  startText(editor, { x: 50, y: 50 })
  const draft = editor.state.editingTextId!
  await click(opener)
  const close = vi.mocked(button('Close Layers panel').focus!)
  close.mockClear()
  await click(findAll(dock, 'button').find(node => node.class === 'button-quiet layer-name')!)
  expect(graph.getNode(draft)?.id).toBeUndefined()
  expect(editor.state.selectedIds.has(draft)).toBe(false)
  expect(close).toHaveBeenCalled()
})

test('the eye and lock change the named layer with one undo step each', async () => {
  const { editor, graph, page, opener, button } = mount()
  const headline = graph.createNode('TEXT', page.id, { name: 'Headline' })
  const hide = vi.spyOn(editor, 'toggleNodeVisibility')
  const lock = vi.spyOn(editor, 'toggleNodeLock')
  await click(opener)
  await click(button('Hide Headline'))
  expect(hide).toHaveBeenCalledWith(headline.id)
  expect(button('Show Headline')['aria-pressed']).toBe(false)
  await click(button('Lock Headline'))
  expect(lock).toHaveBeenCalledWith(headline.id)
  expect(button('Unlock Headline')['aria-pressed']).toBe(true)
  editor.undoAction()
  await nextTick()
  expect(button('Lock Headline')['aria-pressed']).toBe(false)
  expect(button('Show Headline')).toBeDefined()
  editor.undoAction()
  await nextTick()
  expect(button('Hide Headline')).toBeDefined()
  expect(editor.undo.canUndo).toBe(false)
})

test('only a lock inherited without a local lock is disabled', async () => {
  const { graph, page, opener, button } = mount()
  const group = graph.createNode('GROUP', page.id, { name: 'Banner', locked: true })
  graph.createNode('TEXT', group.id, { name: 'Headline' })
  graph.createNode('TEXT', group.id, { name: 'Caption', locked: true })
  await click(opener)
  expect(button('Unlock Headline')).toMatchObject({
    'aria-pressed': true, disabled: true, 'aria-description': 'Locked by its group',
  })
  expect(button('Unlock Caption').disabled).toBe(false)
  await click(button('Unlock Banner'))
  expect(button('Lock Headline').disabled).toBe(false)
})

test('an empty panel shows the hint and Escape returns focus to Layers', async () => {
  const { dock, opener, button } = mount()
  expect(opener['aria-expanded']).toBe(false)
  await click(opener)
  expect(opener['aria-expanded']).toBe(true)
  expect(button('Close Layers panel').focus).toHaveBeenCalled()
  expect(text(dock)).toContain('No layers yetAdd text or a picture.')
  press(findAll(dock, 'section')[0]!, 'Escape')
  await nextTick()
  expect(findAll(dock, 'section')).toHaveLength(0)
  expect(opener['aria-expanded']).toBe(false)
  expect(opener.focus).toHaveBeenCalled()
})

test('a failed toggle logs its cause and Retry repeats that action on the same layer', async () => {
  const { editor, graph, page, dock, opener, button } = mount()
  const layer = graph.createNode('TEXT', page.id, { name: 'Headline' })
  const error = new Error('Cannot hide')
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const hide = vi.spyOn(editor, 'toggleNodeVisibility').mockImplementationOnce(() => { throw error })
  await click(opener)
  await click(button('Hide Headline'))
  expect(log).toHaveBeenCalledWith('design.layers.toggle_failed', error)
  expect(text(dock)).toContain('Couldn’t change that layer.')
  await click(button('Retry'))
  expect(hide.mock.calls).toEqual([[layer.id], [layer.id]])
  expect(text(dock)).not.toContain('Couldn’t change that layer.')
})

test.each(['Hide', 'Lock'])('%s comes after typing in the undo history', async action => {
  const { editor, graph, page, opener, button } = mountWithText()
  const layer = graph.createNode('TEXT', page.id, { name: 'Headline', text: 'Before' })
  editor.startTextEditing(layer.id)
  editor.textEditor!.selectAll()
  editor.textEditor!.insert('After', layer)
  editor.updateTextEditNode(layer.id, { text: editor.textEditor!.state!.text })
  await click(opener)
  await click(button(`${action} Headline`))
  expect(layer).toMatchObject({ visible: action !== 'Hide', locked: action === 'Lock' })
  editor.undoAction()
  expect(layer).toMatchObject({ visible: true, locked: false, text: 'After' })
  editor.undoAction()
  expect(layer.text).toBe('Before')
})

test('removing a local lock under a locked group moves focus to the layer name', async () => {
  const { graph, page, opener, button } = mount()
  const group = graph.createNode('GROUP', page.id, { name: 'Banner', locked: true })
  graph.createNode('TEXT', group.id, { name: 'Headline', locked: true })
  await click(opener)
  const lock = button('Unlock Headline')
  lock.focus!()
  await click(lock)
  expect(lock.disabled).toBe(true)
  expect(button('Headline').focus).toHaveBeenCalled()
})

test('a failed toggle cannot be retried in another design with the same layer id', async () => {
  const { editor, graph, page, opener, button } = mount()
  const layer = graph.createNode('TEXT', page.id, { name: 'Headline' })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(editor, 'toggleNodeLock').mockImplementationOnce(() => { throw new Error('Cannot lock') })
  await click(opener)
  await click(button('Lock Headline'))
  expect(button('Retry')).toBeDefined()

  const next = createDesignEditor()
  next.graph.createNodeWithId(layer.id, 'TEXT', next.page.id, { name: 'Caption' })
  editor.replaceGraph(next.graph)
  await nextTick()
  expect(button('Lock Caption')).toBeDefined()
  expect(button('Retry')).toBeUndefined()
})
