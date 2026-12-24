// @vitest-environment vue-client
import { createRenderer, nextTick, reactive } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import MemoryMeter from './MemoryMeter.vue'

const measure = vi.hoisted(() => vi.fn())
const editor = { state: reactive({ sceneVersion: 0 }), graph: {}, onEditorEvent: vi.fn() }
vi.mock('../engine/index.ts', () => ({ useEditor: () => editor, measureDocumentMemory: measure }))

type Node = { tag?: string; text?: string; children: Node[]; parent?: Node; [key: string]: unknown }
function content(node: Node): string {
  return (node.text ?? '') + node.children.map(content).join('')
}

function tags(node: Node): string[] {
  return [node.tag ?? '', ...node.children.flatMap(tags)]
}

function mountMeter() {
  let replaceGraph!: () => void
  const unsubscribe = vi.fn()
  editor.onEditorEvent.mockImplementation((event, listener) => {
    expect(event).toBe('graph:replaced')
    replaceGraph = listener
    return unsubscribe
  })
  const root: Node = { children: [] }
  const renderer = createRenderer<Node, Node>({
    createElement: tag => ({ tag, children: [], showModal: vi.fn(), close: vi.fn() }),
    patchProp(element, key, _, value) { element[key] = value },
    setElementText(element, text) { element.text = text },
    createText: text => ({ text, children: [] }),
    createComment: () => ({ children: [] }),
    setText(node, text) { node.text = text },
    insert(child, parent, anchor) {
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, child)
      child.parent = parent
    },
    remove(child) { child.parent?.children.splice(child.parent.children.indexOf(child), 1) },
    parentNode: node => node.parent ?? null,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
  })
  const app = renderer.createApp(MemoryMeter)
  app.mount(root)
  onTestFinished(() => {
    app.unmount()
    expect(unsubscribe).toHaveBeenCalledOnce()
    measure.mockReset()
    vi.useRealTimers()
  })
  return { root, replaceGraph }
}

test('skips mount, measures on replacement, and waits a full quiet second after the last edit', async () => {
  vi.useFakeTimers()
  measure.mockReturnValue({ level: 'ok', ratio: 0.2 })
  const { root, replaceGraph } = mountMeter()
  await vi.advanceTimersByTimeAsync(1000)
  expect(measure).not.toHaveBeenCalled()
  replaceGraph()
  editor.state.sceneVersion++
  await nextTick()
  expect(measure).toHaveBeenCalledWith(editor.graph)
  expect(content(root)).toBe('')
  await vi.advanceTimersByTimeAsync(1000)
  expect(measure).toHaveBeenCalledOnce()
  editor.state.sceneVersion++
  await vi.advanceTimersByTimeAsync(800)
  editor.state.sceneVersion++
  await vi.advanceTimersByTimeAsync(999)
  expect(measure).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(1)
  expect(measure).toHaveBeenCalledTimes(2)
})

test.each([['warn', 0.72, 72], ['high', 0.999, 99]] as const)('shows a triangle and percentage at %s', async (level, ratio, percent) => {
  const { root, replaceGraph } = mountMeter()
  measure.mockReturnValue({ level, ratio, nodeCount: 20, imageCount: 0, largestImages: [] })
  replaceGraph()
  await nextTick()
  const strip = root.children.find(node => node.role === 'status')!
  expect(strip.class).toContain('warning')
  expect(content(strip)).toContain(`This design is using ${percent}% of what the browser can hold.`)
  expect(tags(strip)).toContain('svg')
  expect(tags(strip)).not.toContain('circle')
  expect(content(strip)).toContain('Manage memory')

  measure.mockReturnValue({ level: 'ok', ratio: 0.59 })
  replaceGraph()
  await nextTick()
  expect(content(root)).toBe('')
})

test('at the limit the Danger strip offers recovery and Manage memory opens the largest pictures by layer', async () => {
  const { root, replaceGraph } = mountMeter()
  const names = ['Cover', 'Background', 'Portrait', 'Sky', 'Logo']
  const largestImages = names.map((name, i) => ({ hash: String(i), name, bytes: (5 - i) * 1024 * 1024 }))
  measure.mockReturnValue({ level: 'full', ratio: 1, nodeCount: 34, imageCount: 9, largestImages })
  replaceGraph()
  await nextTick()
  const strip = root.children.find(node => node.role === 'alert')!
  expect(strip.class).not.toContain('warning')
  expect(tags(strip)).toContain('circle')
  expect(content(strip)).toContain("This design is at the browser's memory limit. Save as file, then remove or shrink the biggest pictures.")
  const manage = strip.children.find(node => content(node) === 'Manage memory')!
  ;(manage.onClick as () => void)()
  const dialog = root.children.find(node => node.tag === 'dialog')!
  expect(dialog.showModal).toHaveBeenCalledOnce()
  expect(content(dialog)).toContain('100%')
  expect(content(dialog)).toContain('34 nodes · 9 pictures')
  const list = dialog.children.find(node => node.tag === 'ol')!
  expect(list.children.filter(node => node.tag === 'li').map(content)).toEqual(names.map((name, i) => name + (5 - i) + '.0 MB'))
})
