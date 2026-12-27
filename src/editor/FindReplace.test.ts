// @vitest-environment vue-client
import { createRenderer, h, nextTick, reactive } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import type { Editor, TextMatch } from '../engine/index.ts'
import FindReplace from './FindReplace.vue'

const engine = vi.hoisted(() => ({
  useEditor: vi.fn(), useDocumentShortcuts: vi.fn(), findTextMatches: vi.fn(), focusTextMatch: vi.fn(), replaceTextMatches: vi.fn(),
}))
vi.mock('../engine/index.ts', () => engine)

const first: TextMatch = { pageId: 'front', nodeId: '1', nodeName: 'Title', text: 'cat', start: 0, end: 3, locked: false }
const second = { ...first, nodeId: '2' }
const locked = { ...first, nodeId: '3', locked: true }

type Element = {
  tag: string
  text?: string
  [key: string]: unknown
}

const design = await vi.importActual<typeof import('../engine/index.ts')>('../engine/index.ts')

function mount(realEditor?: Editor) {
  const state = reactive({ sceneVersion: 0, currentPageId: 'front', selectedIds: new Set<string>() })
  const editor = { state, graph: { getNode: () => ({ text: 'cat' }) }, onEditorEvent: () => () => {}, undo: { peekUndo: () => undefined } }
  engine.useEditor.mockReturnValue(realEditor ?? editor)
  if (realEditor) {
    engine.useDocumentShortcuts.mockImplementation(design.useDocumentShortcuts)
    engine.findTextMatches.mockImplementation(design.findTextMatches)
    engine.replaceTextMatches.mockImplementation(design.replaceTextMatches)
    engine.focusTextMatch.mockImplementation(design.focusTextMatch)
  } else {
    engine.findTextMatches.mockImplementation((_, query) => query === 'cat' ? [first, second] : [])
  }
  const win = new EventTarget()
  const listen = vi.spyOn(win, 'addEventListener')
  vi.stubGlobal('window', win)
  const elements: Element[] = []
  const renderer = createRenderer<Element, Element>({
    createElement(tag) {
      const element: Element = {
        tag, focus: vi.fn(), select: vi.fn(), show: vi.fn(), close: vi.fn(),
        addEventListener(type: string, handler: EventListener) { element[type] = handler },
      }
      elements.push(element)
      return element
    },
    patchProp(element, key, _, value) { element[key] = value },
    setElementText(element, text) { element.text = text },
    createText: text => ({ tag: 'text', text }),
    createComment: () => ({ tag: 'comment' }),
    setText(node, text) { node.text = text },
    insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null,
  })
  const app = renderer.createApp({ setup() {
    if (realEditor) design.provideEditor(realEditor)
    return () => h(FindReplace)
  } })
  app.mount({ tag: 'root' })
  onTestFinished(() => {
    app.unmount()
    vi.resetAllMocks()
    vi.unstubAllGlobals()
  })
  const button = (name: string) => elements.find(el => el.tag === 'button' && (el['aria-label'] ?? el.text) === name)!
  const inputs = elements.filter(el => el.tag === 'input')
  const dialog = elements.find(el => el.tag === 'dialog')!
  const counter = elements.find(el => el.tag === 'output')!
  const status = elements.find(el => el.role === 'status')!
  function keydown(key: string, modifiers: KeyboardEventInit = {}) {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key, ...modifiers })
    const stop = vi.spyOn(event, 'stopPropagation')
    win.dispatchEvent(event)
    return { event, stop }
  }
  async function click(name: string) {
    const activate = button(name).onClick as () => void
    activate()
    await nextTick()
  }
  async function input(index: number, value: string | boolean) {
    const field = inputs[index]!
    const type = typeof value === 'boolean' ? 'change' : 'input'
    field[type === 'change' ? 'checked' : 'value'] = value
    const handle = field[type] as (event: { target: Element }) => void
    handle({ target: field })
    await nextTick()
  }
  const highlighted = () => elements.find(el => el.tag === 'mark')?.text
  return { editor, listen, button, inputs, dialog, counter, status, keydown, click, input, highlighted }
}

test('Ctrl/⌘+F opens a non-modal dialog or selects Find again, Escape returns focus', async () => {
  const { listen, button, inputs, dialog, keydown, input, editor } = mount()
  expect(engine.findTextMatches).not.toHaveBeenCalled()
  expect(listen).toHaveBeenCalledWith('keydown', expect.any(Function), { capture: true })
  expect(button('Find and replace')['aria-keyshortcuts']).toBe('Control+F Meta+F')
  expect(keydown('f', { ctrlKey: true, shiftKey: true }).event.defaultPrevented).toBe(false)
  const { event, stop } = keydown('f', { ctrlKey: true })
  expect(event.defaultPrevented).toBe(true)
  expect(stop).toHaveBeenCalledOnce()
  expect(inputs[0]!.focus).toHaveBeenCalledOnce()
  await input(0, 'cat')
  expect(keydown('F', { metaKey: true }).event.defaultPrevented).toBe(true)
  expect(inputs[0]!.select).toHaveBeenCalledTimes(2)
  expect(dialog.show).toHaveBeenCalledOnce()
  keydown('Escape')
  expect(dialog.close).toHaveBeenCalledOnce()
  expect(button('Find and replace').focus).toHaveBeenCalledOnce()
  engine.findTextMatches.mockClear()
  editor.state.sceneVersion++
  await nextTick()
  expect(engine.findTextMatches).not.toHaveBeenCalled()
})

test('typing, options, page changes and scene edits refresh the counter', async () => {
  const { editor, counter, click, input } = mount()
  await click('Find and replace')
  await input(0, 'ca')
  expect(counter.text).toBe('No matches')
  await input(0, 'cat')
  expect(counter.text).toBe('1 of 2')
  expect(engine.findTextMatches).toHaveBeenLastCalledWith(editor.graph, 'cat',
    { pageId: 'front', matchCase: false, wholeWord: false })
  editor.state.currentPageId = 'back'
  await nextTick()
  expect(engine.findTextMatches).toHaveBeenLastCalledWith(editor.graph, 'cat', expect.objectContaining({ pageId: 'back' }))
  await input(2, true)
  await input(3, true)
  await input(4, true)
  expect(engine.findTextMatches).toHaveBeenLastCalledWith(editor.graph, 'cat',
    { pageId: undefined, matchCase: true, wholeWord: true })
  engine.findTextMatches.mockReturnValue([second])
  editor.state.sceneVersion++
  await nextTick()
  expect(counter.text).toBe('1 of 1')
})

test('Next, Previous and Enter in either direction navigate with wraparound', async () => {
  const { editor, inputs, counter, click, input } = mount()
  await click('Find and replace')
  await input(0, 'cat')
  await click('Next')
  expect(counter.text).toBe('2 of 2')
  expect(engine.focusTextMatch).toHaveBeenLastCalledWith(editor, second)
  editor.state.sceneVersion++
  await nextTick()
  expect(counter.text).toBe('2 of 2')
  await click('Previous')
  expect(engine.focusTextMatch).toHaveBeenLastCalledWith(editor, first)
  const enter = inputs[0]!.onKeydown as (event: KeyboardEventInit & { preventDefault: () => void }) => void
  enter({ key: 'Enter', shiftKey: true, preventDefault: vi.fn() })
  expect(engine.focusTextMatch).toHaveBeenLastCalledWith(editor, second)
  enter({ key: 'Enter', preventDefault: vi.fn() })
  expect(engine.focusTextMatch).toHaveBeenLastCalledWith(editor, first)
})

test('Replace advances past a case-only change that still matches', async () => {
  const { editor, click, input, counter } = mount()
  await click('Find and replace')
  await input(0, 'cat')
  await input(1, 'Cat')
  engine.replaceTextMatches.mockReturnValueOnce({ replaced: 1, skippedLocked: 0 })
  await click('Replace')
  expect(counter.text).toBe('2 of 2')
  expect(engine.focusTextMatch).toHaveBeenLastCalledWith(editor, second)
})

test('Replace targets the current match, Replace all reports skipped layers once each', async () => {
  const { editor, status, click, input, button } = mount()
  const matches = [first, second, locked, { ...locked, start: 4, end: 7 }]
  engine.findTextMatches.mockReturnValue(matches)
  await click('Find and replace')
  await input(0, 'cat')
  await input(1, 'kitten')
  await click('Next')
  const remaining = [first, ...matches.slice(2)]
  engine.replaceTextMatches.mockImplementationOnce(() => {
    engine.findTextMatches.mockReturnValue(remaining)
    editor.state.sceneVersion++
    return { replaced: 1, skippedLocked: 0 }
  })
  await click('Replace')
  expect(engine.replaceTextMatches).toHaveBeenCalledWith(editor, [second], 'kitten', 'Replace')
  expect(button('Replace').disabled).toBe(true)
  engine.replaceTextMatches.mockReturnValueOnce({ replaced: 1, skippedLocked: 2 })
  await click('Replace all')
  expect(engine.replaceTextMatches).toHaveBeenCalledWith(editor, remaining, 'kitten', 'Replace all')
  expect(status.text).toBe('Replaced 1. 1 locked layer skipped.')
})

test('All pages finds and replaces on unopened pages of a reopened design', async () => {
  const { editor, graph, page } = design.createDesignEditor()
  onTestFinished(() => editor.dispose())
  graph.createNode('TEXT', page.id, { text: 'cat' })
  graph.createNode('TEXT', graph.addPage('Back').id, { text: 'cat' })
  await design.openFigBytes(editor, await design.serializeDocument(editor))
  const back = editor.graph.getPages()[1]!
  const { click, input, counter } = mount(editor)
  await click('Find and replace')
  await input(0, 'cat')
  expect(counter.text).toBe('1 of 1')
  expect(editor.graph.getChildren(back.id)).toHaveLength(0)
  await input(4, true)
  expect(counter.text).toBe('1 of 2')
  await input(1, 'dog')
  await click('Replace all')
  expect(editor.graph.getChildren(back.id)[0]?.text).toBe('dog')
  editor.undoAction()
  expect(editor.graph.getChildren(back.id)[0]?.text).toBe('cat')
})

test('Replace follows the shape selected in Layers even though the match is its text child', async () => {
  const { editor, graph } = design.createDesignEditor()
  onTestFinished(() => editor.dispose())
  const shapes = [0, 150].map(x => editor.createShape('SHAPE_WITH_TEXT', x, 0, 100, 100))
  const labels = shapes.map(id => graph.getChildren(id).find(child => child.type === 'TEXT')!)
  for (const label of labels) graph.updateNode(label.id, { text: 'cat' })
  const { click, input } = mount(editor)
  await click('Find and replace')
  await input(0, 'cat')
  await input(1, 'dog')
  expect(editor.state.selectedIds).toEqual(new Set([shapes[0]]))
  editor.select([shapes[1]!])
  await nextTick()
  await click('Replace')
  expect(labels.map(label => label.text)).toEqual(['cat', 'dog'])
})

test('Next and Previous highlight the matching characters within one layer', async () => {
  const { editor, graph, page } = design.createDesignEditor()
  onTestFinished(() => editor.dispose())
  graph.createNode('TEXT', page.id, { text: 'one cat, two CAT' })
  const { click, input, highlighted } = mount(editor)
  await click('Find and replace')
  await input(0, 'cat')
  expect(highlighted()).toBe('cat')
  await click('Next')
  expect(highlighted()).toBe('CAT')
  await click('Previous')
  expect(highlighted()).toBe('cat')
})

test('Undo restores the focused occurrence within the same layer after Replace all', async () => {
  const { editor, graph, page } = design.createDesignEditor()
  onTestFinished(() => editor.dispose())
  const label = graph.createNode('TEXT', page.id, { text: 'cat cat' })
  const { click, input } = mount(editor)
  await click('Find and replace')
  await input(0, 'cat')
  await click('Next')
  await input(1, 'dog')
  await click('Replace all')
  expect(label.text).toBe('dog dog')
  editor.undoAction()
  await nextTick()
  await input(1, 'kitten')
  await click('Replace')
  expect(graph.getNode(label.id)?.text).toBe('cat kitten')
})

test('Ctrl+Z on Replace undoes the document edit and a text field keeps its own undo', async () => {
  const { editor, graph, page } = design.createDesignEditor()
  onTestFinished(() => editor.dispose())
  const label = graph.createNode('TEXT', page.id, { text: 'cat cat' })
  const { dialog, button, inputs, click, input } = mount(editor)
  await click('Find and replace')
  await input(0, 'cat')
  await input(1, 'dog')
  await click('Replace')
  expect(label.text).toBe('dog cat')
  vi.stubGlobal('HTMLInputElement', class { static [Symbol.hasInstance](target: Element) { return target.tag === 'input' } })
  vi.stubGlobal('HTMLTextAreaElement', class {})
  vi.stubGlobal('HTMLElement', class {})
  function undoFrom(target: Element) {
    const event = { key: 'z', code: 'KeyZ', ctrlKey: true, preventDefault: vi.fn(), composedPath: () => [target, dialog] }
    const handle = dialog.onKeydown as ((key: typeof event) => void) | undefined
    handle?.(event)
    return event.preventDefault
  }
  expect(undoFrom(inputs[1]!)).not.toHaveBeenCalled()
  expect(graph.getNode(label.id)?.text).toBe('dog cat')
  expect(undoFrom(button('Replace'))).toHaveBeenCalledOnce()
  expect(graph.getNode(label.id)?.text).toBe('cat cat')
})

test('Replace all counts only changed occurrences within a layer', async () => {
  const { editor, graph, page } = design.createDesignEditor()
  onTestFinished(() => editor.dispose())
  const label = graph.createNode('TEXT', page.id, { text: 'cat Cat' })
  const { status, click, input } = mount(editor)
  await click('Find and replace')
  await input(0, 'cat')
  await input(1, 'Cat')
  await click('Replace all')
  expect(label.text).toBe('Cat Cat')
  expect(status.text).toBe('Replaced 1.')
})

test('All pages follows a manual page switch and the matching layer selected there', async () => {
  const { editor, graph, page } = design.createDesignEditor()
  onTestFinished(() => editor.dispose())
  const front = graph.createNode('TEXT', page.id, { text: 'cat' })
  const back = graph.addPage('Back')
  const firstBack = graph.createNode('TEXT', back.id, { text: 'cat' })
  const selected = graph.createNode('TEXT', back.id, { text: 'cat' })
  const { click, input, counter } = mount(editor)
  await click('Find and replace')
  await input(0, 'cat')
  await input(4, true)
  await input(1, 'dog')
  await editor.switchPage(back.id)
  await nextTick()
  expect(counter.text).toBe('2 of 3')
  editor.select([selected.id])
  await nextTick()
  expect(counter.text).toBe('3 of 3')
  await click('Replace')
  expect([front.text, firstBack.text, selected.text]).toEqual(['cat', 'cat', 'dog'])
  expect(counter.text).toBe('1 of 2')
})

test('All pages disables single Replace after switching to a page without matches', async () => {
  const { editor, graph, page } = design.createDesignEditor()
  onTestFinished(() => editor.dispose())
  graph.createNode('TEXT', page.id, { text: 'cat' })
  const back = graph.addPage('Back')
  const { click, input, button } = mount(editor)
  await click('Find and replace')
  await input(0, 'cat')
  await input(4, true)
  await editor.switchPage(back.id)
  await nextTick()
  expect(button('Replace').disabled).toBe(true)
  expect(button('Next').disabled).toBe(false)
  expect(button('Replace all').disabled).toBe(false)
  await click('Next')
  await vi.waitFor(() => expect(editor.state.currentPageId).toBe(page.id), { timeout: 10_000 })
  expect(button('Replace').disabled).toBe(false)
})

test.each([
  { scope: 'Current page', action: 'Replace', target: 0 },
  { scope: 'All pages', action: 'Replace all', target: 1 },
])('$scope follows the selected layer restored by Undo after $action', async ({ scope, action, target }) => {
  const { editor, graph, page } = design.createDesignEditor()
  onTestFinished(() => editor.dispose())
  const layers = [graph.createNode('TEXT', page.id, { text: 'cat' }), graph.createNode('TEXT', page.id, { text: 'cat' })]
  const { click, input } = mount(editor)
  await click('Find and replace')
  await input(0, 'cat')
  if (scope === 'All pages') await input(4, true)
  if (target === 1) await click('Next')
  await input(1, 'dog')
  await click(action)
  expect(layers.map(layer => layer.text)).toEqual(action === 'Replace' ? ['dog', 'cat'] : ['dog', 'dog'])
  editor.undoAction()
  await nextTick()
  expect(editor.state.selectedIds).toEqual(new Set([layers[target]!.id]))
  await input(1, 'kitten')
  await click('Replace')
  expect(layers.map(layer => graph.getNode(layer.id)?.text)).toEqual(target === 0 ? ['kitten', 'cat'] : ['cat', 'kitten'])
})

test.each([
  ['cat', 'catcat', 'dog', 'catcat dogcat'],
  ['2026', 'FY2026', '2027', 'FY2026 FY2027'],
])('Replace all tracks the focused occurrence when %s grows to %s', async (query, replacement, next, expected) => {
  const { editor, graph, page } = design.createDesignEditor()
  onTestFinished(() => editor.dispose())
  const node = graph.createNode('TEXT', page.id, { text: `${query} ${query}` })
  const { click, input } = mount(editor)
  await click('Find and replace')
  await input(0, query)
  await click('Next')
  await input(1, replacement)
  await click('Replace all')
  await input(1, next)
  await click('Replace')
  expect(node.text).toBe(expected)
})

test('Replace stays on the focused layer when Replace all adds earlier matches', async () => {
  const { editor, graph, page } = design.createDesignEditor()
  onTestFinished(() => editor.dispose())
  const one = graph.createNode('TEXT', page.id, { text: 'cat' })
  const two = graph.createNode('TEXT', page.id, { text: 'cat' })
  const { click, input, counter } = mount(editor)
  await click('Find and replace')
  await input(0, 'cat')
  await click('Next')
  await input(1, 'catcat')
  await click('Replace all')
  expect(counter.text).toBe('3 of 4')
  expect(editor.state.selectedIds).toEqual(new Set([two.id]))
  await input(1, 'dog')
  await click('Replace')
  expect(one.text).toBe('catcat')
  expect(two.text).toBe('dogcat')
})

test('closing Find externally via dialog close resets open so pressing Find again calls show()', async () => {
  const { dialog, click, input, editor } = mount()
  await click('Find and replace')
  expect(dialog.show).toHaveBeenCalledTimes(1)
  await input(0, 'cat')

  // Simulate Android Back calling dialog.close(), which sets open = false and fires close.
  dialog.open = false
  ;(dialog.onClose as (() => void) | undefined)?.()
  await nextTick()

  // While closed, scene changes should not keep running search.
  engine.findTextMatches.mockClear()
  editor.state.sceneVersion++
  await nextTick()
  expect(engine.findTextMatches).not.toHaveBeenCalled()

  // Pressing Find again must call dialog.show() again.
  await click('Find and replace')
  expect(dialog.show).toHaveBeenCalledTimes(2)
})
