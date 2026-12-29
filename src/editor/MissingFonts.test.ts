// @vitest-environment vue-client
import { createRenderer, nextTick } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { mountComponent, textContent } from '../../tests/helpers/mount-component.ts'
import { createLayerClipboard, readyToCopy } from '../engine/clipboard.ts'
import MissingFonts from './MissingFonts.vue'

const engine = vi.hoisted(() => ({
  useEditor: vi.fn(),
  availableFontFamilies: vi.fn(() => ['DM Sans', 'Inter']),
  findMissingFonts: vi.fn(),
  replaceMissingFont: vi.fn(),
  replaceAllMissingFonts: vi.fn(),
}))
vi.mock('../engine/index.ts', () => engine)

type Node = {
  tag?: string; text?: string; parent?: Node; children: Node[]
  onClick?: () => void; onClose?: () => void; onChange?: (event: unknown) => void
  [key: string]: unknown
}

function content(node: Node): string {
  return (node.text ?? '') + node.children.map(content).join('')
}

function tree(node: Node): Node[] {
  return [node, ...node.children.flatMap(tree)]
}

function mount() {
  vi.stubGlobal('window', new EventTarget())
  onTestFinished(() => { vi.unstubAllGlobals() })
  const listeners = new Map<string, (change?: string) => Promise<void>>()
  const editor = {
    graph: {},
    state: { editingTextId: null },
    onEditorEvent(event: string, listener: (change?: string) => Promise<void>) {
      listeners.set(event, listener)
      return () => listeners.delete(event)
    },
  }
  engine.useEditor.mockReturnValue(editor)
  const root: Node = { children: [] }
  const renderer = createRenderer<Node, Node>({
    createElement(tag) {
      const node: Node = { tag, children: [], focus: vi.fn() }
      node.showModal = vi.fn(() => { node.open = true })
      node.close = vi.fn(() => { node.open = false })
      return node
    },
    createText: text => ({ text, children: [] }),
    createComment: () => ({ children: [] }),
    patchProp(node, key, _, value) { node[key] = value },
    setText(node, text) { node.text = text },
    setElementText(node, text) { node.text = text },
    insert(child, parent, anchor) {
      child.parent = parent
      parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, child)
    },
    remove(child) {
      const siblings = child.parent!.children
      siblings.splice(siblings.indexOf(child), 1)
    },
    parentNode: node => node.parent ?? null,
    nextSibling(node) {
      const siblings = node.parent!.children
      return siblings[siblings.indexOf(node) + 1] ?? null
    },
  })
  const app = renderer.createApp(MissingFonts)
  app.mount(root)
  onTestFinished(() => {
    app.unmount()
    expect(listeners.size).toBe(0)
    vi.resetAllMocks()
  })
  return {
    editor,
    element: (tag: string, label?: string) => tree(root).find(node => node.tag === tag && (!label || content(node) === label))!,
    text: () => content(root),
    open: () => listeners.get('graph:replaced')!(),
    history: (change: string) => listeners.get('history:changed')!(change),
  }
}

const missing = { family: 'Helvetica Neue Fake', styles: ['Regular'], names: ['Regular'], nodeIds: ['1', '2'], nodeNames: ['Title', 'Body'] }

test('does not check on mount or ordinary edits and stays empty for an opened design with all fonts', async () => {
  engine.findMissingFonts.mockResolvedValue([])
  const view = mount()
  await view.history('record')
  expect(engine.findMissingFonts).not.toHaveBeenCalled()
  expect(engine.availableFontFamilies).not.toHaveBeenCalled()
  await view.open()
  expect(engine.findMissingFonts).toHaveBeenCalledWith(view.editor.graph)
  expect(view.text()).toBe('')
})

test('the warning names the family, opens a dialog, and returns focus on close', async () => {
  engine.findMissingFonts.mockResolvedValue([missing])
  const view = mount()
  await view.open()
  expect(view.text()).toContain('Font missing. Choose a replacement.')
  // A report's picture leaves out what is marked, so here the names of the design's fonts.
  expect(view.element('div')).toMatchObject({ role: 'alert', 'data-private': '' })
  expect(view.text()).toContain(missing.family)
  expect(view.element('svg')).toBeDefined()
  const button = view.element('button', 'Choose replacement')
  button.onClick!()
  const dialog = view.element('dialog')
  expect(dialog.showModal).toHaveBeenCalledOnce()
  expect(content(dialog)).toContain('2 layers')
  expect(view.element('select').value).toBe('Inter')
  dialog.onClose!()
  expect(button.focus).toHaveBeenCalledOnce()
})

test('Replace uses the chosen font, clears the warning and tracks undo and redo', async () => {
  const canvas = { focus: vi.fn() }
  vi.stubGlobal('document', { querySelector: (selector: string) => selector === '.canvas-stage canvas' ? canvas : null })
  onTestFinished(() => { vi.unstubAllGlobals() })
  engine.findMissingFonts.mockResolvedValueOnce([missing]).mockResolvedValue([])
  engine.replaceMissingFont.mockResolvedValue({ updatedNodes: 2, skippedLocked: 0 })
  const view = mount()
  await view.open()
  view.element('button', 'Choose replacement').onClick!()
  view.element('select').onChange!({ target: { value: 'DM Sans' } })
  await view.element('button', 'Replace').onClick!()
  await nextTick()
  expect(engine.replaceMissingFont).toHaveBeenCalledWith(view.editor, missing.family, 'DM Sans', expect.any(Function))
  expect(view.text()).toBe('')
  expect(canvas.focus).toHaveBeenCalledOnce()
  engine.findMissingFonts.mockResolvedValueOnce([missing])
  await view.history('undo')
  expect(view.text()).toContain(missing.family)
  await view.history('redo')
  expect(view.text()).toBe('')
})

test('Replace all sends each choice together and explains why locked layers remain', async () => {
  const other = { ...missing, family: 'Other Fake', nodeIds: ['3'] }
  engine.findMissingFonts.mockResolvedValueOnce([missing, other]).mockResolvedValue([other])
  engine.replaceAllMissingFonts.mockResolvedValue({ updatedNodes: 2, skippedLocked: 1 })
  const view = mount()
  await view.open()
  view.element('button', 'Choose replacement').onClick!()
  view.element('select').onChange!({ target: { value: 'DM Sans' } })
  await view.element('button', 'Replace all').onClick!()
  await nextTick()
  expect(engine.replaceAllMissingFonts).toHaveBeenCalledWith(view.editor, new Map([[missing.family, 'DM Sans'], [other.family, 'Inter']]), expect.any(Function))
  expect(view.text()).toContain('Skipped 1 locked layer.')
  expect(view.text()).toContain(other.family)
  expect(view.text()).not.toContain(missing.family)
})

test('a slow scan cannot bring back warnings from the previous design', async () => {
  const first = Promise.withResolvers<typeof missing[]>()
  engine.findMissingFonts.mockReturnValueOnce(first.promise).mockResolvedValue([])
  const view = mount()
  const pending = view.open()
  await view.open()
  first.resolve([missing])
  await pending
  expect(view.text()).toBe('')
})

test('a new design can replace immediately and a late answer cannot enable its busy controls', async () => {
  const old = Promise.withResolvers<{ skippedLocked: number }>()
  const fresh = Promise.withResolvers<{ skippedLocked: number }>()
  engine.findMissingFonts.mockResolvedValue([missing])
  engine.replaceMissingFont.mockImplementation((_, _family, choice) => choice === 'Inter' ? old.promise : fresh.promise)
  const view = mount()
  await view.open()
  view.element('button', 'Choose replacement').onClick!()
  const previous = view.element('button', 'Replace').onClick!()
  await view.open()
  expect(view.element('select').disabled).toBe(false)
  view.element('button', 'Choose replacement').onClick!()
  view.element('select').onChange!({ target: { value: 'DM Sans' } })
  const current = view.element('button', 'Replace').onClick!()
  old.resolve({ skippedLocked: 2 })
  await previous
  await nextTick()
  expect(view.element('button', 'Replace all').disabled).toBe(true)
  expect(view.text()).not.toContain('Skipped')
  fresh.resolve({ skippedLocked: 1 })
  await current
  await nextTick()
  expect(view.element('select').disabled).toBe(false)
  expect(view.text()).toContain('Skipped 1 locked layer.')
})

test('closing the dialog dismisses a pending replacement', async () => {
  const request = Promise.withResolvers<{ skippedLocked: number }>()
  engine.findMissingFonts.mockResolvedValue([missing])
  engine.replaceMissingFont.mockReturnValue(request.promise)
  const view = mount()
  await view.open()
  view.element('button', 'Choose replacement').onClick!()
  const pending = view.element('button', 'Replace').onClick!()
  const wanted = engine.replaceMissingFont.mock.lastCall![3]
  expect(wanted()).toBe(true)
  view.element('button', 'Close').onClick!()
  // A native dialog is closed before its queued close event runs.
  expect(wanted()).toBe(false)
  view.element('dialog').onClose!()
  request.resolve({ skippedLocked: 2 })
  await pending
  await nextTick()
  expect(view.text()).not.toContain('Skipped')
  expect(view.element('select').disabled).toBe(false)
})

test('pasting the original layer brings back the warning after replacing the last missing font', async () => {
  const real = await vi.importActual<typeof import('../engine/index.ts')>('../engine/index.ts')
  const { editor, graph, page } = real.createDesignEditor()
  const title = graph.createNode('TEXT', page.id, { text: 'Sale', fontFamily: missing.family })
  editor.select([title.id])
  vi.stubGlobal('window', new EventTarget())
  engine.useEditor.mockReturnValue(editor)
  engine.findMissingFonts.mockImplementation(real.findMissingFonts)
  const { app, root } = mountComponent(MissingFonts)
  onTestFinished(() => { app.unmount(); editor.dispose(); vi.unstubAllGlobals(); vi.resetAllMocks() })
  await vi.waitFor(() => expect(textContent(root)).toContain(missing.family), { timeout: 10_000 })
  await readyToCopy()
  const clipboard = createLayerClipboard(editor)
  const copy = clipboard.copy()!
  await copy.whole
  await real.replaceMissingFont(editor, missing.family, 'Inter')
  await vi.waitFor(() => expect(textContent(root)).toBe(''), { timeout: 10_000 })
  await clipboard.paste({ ...copy, files: [] })
  expect(editor.getSelectedNode()?.fontFamily).toBe(missing.family)
  await vi.waitFor(() => expect(textContent(root)).toContain(missing.family), { timeout: 10_000 })
})
