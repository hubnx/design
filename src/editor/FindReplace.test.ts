// @vitest-environment vue-client
import { createRenderer, nextTick, reactive } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import type { TextMatch } from '../engine/index.ts'
import FindReplace from './FindReplace.vue'

const engine = vi.hoisted(() => ({
  useEditor: vi.fn(), findTextMatches: vi.fn(), focusTextMatch: vi.fn(), replaceTextMatches: vi.fn(),
}))
vi.mock('../engine/index.ts', () => engine)

const first: TextMatch = { pageId: 'front', nodeId: '1', nodeName: 'Title', start: 0, end: 3, locked: false }
const second = { ...first, nodeId: '2' }
const locked = { ...first, nodeId: '3', locked: true }

type Element = {
  tag: string
  text?: string
  [key: string]: unknown
}

function mount() {
  const state = reactive({ sceneVersion: 0, currentPageId: 'front' })
  const editor = { state, graph: {} }
  engine.useEditor.mockReturnValue(editor)
  engine.findTextMatches.mockImplementation((_, query) => query === 'cat' ? [first, second] : [])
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
  const app = renderer.createApp(FindReplace)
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
  return { editor, listen, button, inputs, dialog, counter, status, keydown, click, input }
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
