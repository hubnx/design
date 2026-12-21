// @vitest-environment vue-client
import { createRenderer, h, nextTick } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { createDesignEditor, getAltText, provideEditor } from '../engine/index.ts'
import AccessibilityCheck from './AccessibilityCheck.vue'

type Node = {
  tag?: string
  text?: string
  children: Node[]
  parent?: Node
  onClick?: () => Promise<void>
  onClose?: () => void
  onInput?: (event: { target: { value: string } }) => void
  onChange?: (event: { target: { value: string } }) => void
  [key: string]: unknown
}

function content(node: Node): string {
  return (node.text ?? '') + node.children.map(content).join('')
}

function nodes(node: Node): Node[] {
  return [node, ...node.children.flatMap(nodes)]
}

function mount() {
  vi.useFakeTimers()
  const { editor, graph, page } = createDesignEditor()
  const white = { type: 'SOLID' as const, color: { r: 1, g: 1, b: 1, a: 1 }, opacity: 1, visible: true }
  const frame = graph.createNode('FRAME', page.id, { fills: [white] })
  const photo = graph.createNode('RECTANGLE', frame.id, { name: 'Pond', fills: [{ ...white, type: 'IMAGE' }] })
  const heading = graph.createNode('TEXT', frame.id, { name: 'Caption', text: 'Sunrise', fontSize: 16,
    fills: [{ ...white, color: { r: 0.6, g: 0.6, b: 0.6, a: 1 } }] })
  const read = vi.spyOn(graph, 'getChildren')
  const root: Node = { children: [] }
  const renderer = createRenderer<Node, Node>({
    createElement: tag => ({ tag, children: [], focus: vi.fn(), showModal: vi.fn(), close(this: Node) { this.onClose!() } }),
    patchProp(el, key, _, val) { el[key] = val },
    setElementText(el, text) { el.text = text },
    createText: text => ({ text, children: [] }),
    createComment: () => ({ children: [] }),
    setText(node, text) { node.text = text },
    insert(child, parent, anchor) {
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index >= 0) parent.children.splice(index, 0, child)
      else parent.children.push(child)
      child.parent = parent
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
  const app = renderer.createApp({ setup() {
    provideEditor(editor)
    return () => h(AccessibilityCheck)
  } })
  app.mount(root)
  onTestFinished(() => {
    app.unmount()
    editor.dispose()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  const find = (tag: string, label?: string) => nodes(root).find(node =>
    node.tag === tag && (!label || node['aria-label'] === label))!
  const opener = find('button', 'Accessibility check')
  return { editor, graph, page, photo, heading, read, find, opener, open: () => opener.onClick!() }
}

test('the badge starts only on opening and refreshes a second after the last change, even when closed', async () => {
  const { editor, graph, photo, heading, opener, open, read, find } = mount()
  editor.state.sceneVersion++
  await vi.advanceTimersByTimeAsync(1000)
  expect(read).not.toHaveBeenCalled()
  expect(content(opener)).toBe('')
  await open()
  expect(find('dialog').showModal).toHaveBeenCalledOnce()
  expect(content(opener)).toBe('2')
  find('dialog').onClose!()
  await nextTick()
  expect(opener.focus).toHaveBeenCalledOnce()
  graph.updateNode(photo.id, { visible: false })
  await vi.advanceTimersByTimeAsync(700)
  graph.updateNode(heading.id, { visible: false })
  await vi.advanceTimersByTimeAsync(999)
  expect(content(opener)).toBe('2')
  await vi.advanceTimersByTimeAsync(1)
  expect(content(opener)).toBe('')
  await open()
  expect(content(find('dialog'))).toContain('No accessibility problems found.')
})

test('the dialog lists both issues, counts typing live and resolves a complete description as one edit', async () => {
  const { editor, photo, opener, open, find } = mount()
  await open()
  const dialog = find('dialog')
  expect(content(dialog)).toContain('1 picture needs a description, 1 text is hard to read.')
  expect(content(dialog)).toContain('Pictures')
  expect(content(dialog)).toContain('Pond')
  expect(content(dialog)).toContain('Text contrast')
  expect(content(dialog)).toContain('Caption')
  expect(content(dialog)).toContain('2.8 : 1, needs 4.5 : 1')
  const field = find('input', 'Description for Pond')
  expect(field.maxlength).toBe(250)
  field.onInput!({ target: { value: 'A' } })
  const event = { target: { value: 'A duck' } }
  field.onInput!(event)
  await nextTick()
  expect(content(find('output'))).toBe('6 / 250')
  field.onChange!(event)
  await nextTick()
  expect(getAltText(photo).text).toBe('A duck')
  expect(content(dialog)).not.toContain('Pond')
  expect(content(opener)).toBe('1')
  editor.undoAction()
  await vi.advanceTimersByTimeAsync(1000)
  expect(content(dialog)).toContain('Pond')
  expect(editor.undo.canUndo).toBe(false)
  const checkbox = nodes(dialog).find(node => node.type === 'checkbox')!
  checkbox.onChange!({ target: { value: 'on' } })
  await nextTick()
  expect(getAltText(photo).decorative).toBe(true)
  expect(content(dialog)).not.toContain('Pond')
})

test('a failing contrast ratio never rounds up to the required ratio in the dialog', async () => {
  const { graph, heading, open, find } = mount()
  const grey = 119 / 255
  graph.updateNode(heading.id, { fills: [{ ...heading.fills[0]!, color: { r: grey, g: grey, b: grey, a: 1 } }] })
  await open()
  expect(content(find('dialog'))).toContain('4.48 : 1, needs 4.5 : 1')
})

test('Show switches back to the audited page before selecting and zooming to the layer', async () => {
  const { editor, graph, page, heading, open, find } = mount()
  const other = graph.addPage('Second')
  const zoom = vi.spyOn(editor, 'zoomToSelection')
  await open()
  await editor.switchPage(other.id)
  await find('button', 'Show Caption').onClick!()
  expect(editor.state.currentPageId).toBe(page.id)
  expect([...editor.state.selectedIds]).toEqual([heading.id])
  expect(zoom).toHaveBeenCalledOnce()
  expect(find('dialog')).toBeUndefined()
})
