// @vitest-environment vue-client
// Rule: SelectionActions shows layer actions only for an active non-text-editing selection, respects self and
// ancestor locks, turns Delete into a one-step Undo notice, and recovers from editor errors with Retry.
import { createRenderer, nextTick, reactive, ref } from 'vue'
import { afterEach, expect, test, vi } from 'vitest'
import SelectionActions from './SelectionActions.vue'

type SelectedLayer = { id: string; name: string; locked?: boolean }

const selectedNode = ref<SelectedLayer | null>(null)
const selectedCount = ref(0)

const editor = {
  state: reactive({
    selectedIds: new Set<string>(),
    editingTextId: null as string | null,
    sceneVersion: 0,
  }),
  graph: {
    closest: vi.fn((_id: string, _predicate: (node: { locked?: boolean }) => boolean): { id: string; locked?: boolean } | undefined => undefined),
  },
  duplicateSelected: vi.fn(),
  deleteSelected: vi.fn(),
  bringForward: vi.fn(),
  sendBackward: vi.fn(),
  toggleLock: vi.fn(),
  undoAction: vi.fn(),
}

vi.mock('../engine/index.ts', () => ({
  useEditor: () => editor,
  useSelectionState: () => ({ selectedNode, selectedCount }),
}))

type Node = {
  tag?: string
  text?: string
  children: Node[]
  focus?: ReturnType<typeof vi.fn>
  [key: string]: unknown
}

function textContent(node: Node | undefined): string {
  if (!node) return ''
  return (node.text ?? '') + node.children.map(textContent).join('')
}

function findAll(root: Node, predicate: (node: Node) => boolean): Node[] {
  const out: Node[] = []
  if (predicate(root)) out.push(root)
  for (const child of root.children) out.push(...findAll(child, predicate))
  return out
}

function mountActions() {
  vi.stubGlobal('window', {})
  const root: Node = { tag: 'root', children: [] }
  const renderer = createRenderer<Node, Node>({
    createElement: (tag) => ({ tag, children: [], focus: vi.fn() }),
    patchProp(el, key, _, val) { el[key] = val },
    setElementText(el, text) { el.text = text },
    createText: (text) => ({ text, children: [] }),
    createComment: () => ({ children: [] }),
    setText(node, text) { node.text = text },
    insert(child, parent, anchor) {
      const existing = parent.children.indexOf(child)
      if (existing >= 0) parent.children.splice(existing, 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index >= 0) parent.children.splice(index, 0, child)
      else parent.children.push(child)
      child.parent = parent
    },
    remove(child) {
      const parent = child.parent as Node | undefined
      if (!parent) return
      parent.children.splice(parent.children.indexOf(child), 1)
      child.parent = undefined
    },
    parentNode: (node) => (node?.parent as Node | null) ?? null,
    nextSibling(node) {
      const parent = node?.parent as Node | undefined
      if (!parent) return null
      return parent.children[parent.children.indexOf(node) + 1] ?? null
    },
  })
  const app = renderer.createApp(SelectionActions)
  app.mount(root)
  return { app, root }
}

function resetFixture() {
  vi.clearAllMocks()
  selectedNode.value = null
  selectedCount.value = 0
  editor.state.selectedIds = new Set()
  editor.state.editingTextId = null
  editor.state.sceneVersion = 0
  editor.graph.closest.mockReset().mockReturnValue(undefined)
}

function selectOne(layer: SelectedLayer) {
  selectedNode.value = layer
  selectedCount.value = 1
  editor.state.selectedIds = new Set([layer.id])
}

function clearSelection() {
  selectedNode.value = null
  selectedCount.value = 0
  editor.state.selectedIds = new Set()
}

function click(button: Node) {
  ;(button.onClick as () => void)()
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  resetFixture()
})

test('renders nothing when nothing is selected or while editing text', async () => {
  resetFixture()
  const { app, root } = mountActions()

  expect(findAll(root, (n) => n.role === 'group')).toHaveLength(0)

  selectOne({ id: 'n1', name: 'Headline' })
  editor.state.editingTextId = 'n1'
  await nextTick()
  expect(findAll(root, (n) => n.role === 'group')).toHaveLength(0)

  editor.state.editingTextId = null
  await nextTick()
  expect(findAll(root, (n) => n.role === 'group')).toHaveLength(1)

  app.unmount()
})

test('one selected layer shows five named buttons in order and each invokes its editor method once', async () => {
  resetFixture()
  selectOne({ id: 'n1', name: 'Headline' })
  const { app, root } = mountActions()

  const group = findAll(root, (n) => n.role === 'group' && n['aria-label'] === 'Layer actions')[0]!
  const buttons = findAll(group, (n) => n.tag === 'button')
  expect(buttons.map((b) => textContent(b).trim())).toEqual(['Duplicate', 'Forward', 'Backward', 'Lock', 'Delete'])
  expect(buttons.map((b) => b['aria-label'])).toEqual([
    'Duplicate Headline',
    'Bring Headline forward',
    'Send Headline backward',
    'Lock Headline',
    'Delete Headline',
  ])
  expect(String(buttons[4]!.class)).toContain('danger')
  expect(String(buttons[4]!.class)).not.toContain('button-main')

  click(buttons[0]!)
  expect(editor.duplicateSelected).toHaveBeenCalledTimes(1)
  expect(buttons[0]!.focus).toHaveBeenCalledTimes(1)

  click(buttons[1]!)
  expect(editor.bringForward).toHaveBeenCalledTimes(1)

  click(buttons[2]!)
  expect(editor.sendBackward).toHaveBeenCalledTimes(1)

  click(buttons[3]!)
  expect(editor.toggleLock).toHaveBeenCalledTimes(1)

  click(buttons[4]!)
  expect(editor.deleteSelected).toHaveBeenCalledTimes(1)

  app.unmount()
})

test('three selected layers hide Forward, Backward and Lock and label Duplicate and Delete for 3 layers', async () => {
  resetFixture()
  selectedNode.value = null
  selectedCount.value = 3
  editor.state.selectedIds = new Set(['n1', 'n2', 'n3'])
  const { app, root } = mountActions()

  const buttons = findAll(root, (n) => n.tag === 'button')
  expect(buttons.map((b) => textContent(b).trim())).toEqual(['Duplicate', 'Delete'])
  expect(buttons[0]!['aria-label']).toBe('Duplicate 3 layers')
  expect(buttons[1]!['aria-label']).toBe('Delete 3 layers')

  app.unmount()
})

test('a self-locked layer leaves only Unlock enabled; a layer under a locked group disables all five and shows a hint', async () => {
  resetFixture()
  selectOne({ id: 'n1', name: 'Headline', locked: true })
  editor.graph.closest.mockImplementation((id, predicate) => {
    const node = { id, locked: true }
    return predicate(node) ? node : undefined
  })
  const { app, root } = mountActions()

  let buttons = findAll(root, (n) => n.tag === 'button')
  expect(buttons.map((b) => textContent(b).trim())).toEqual(['Duplicate', 'Forward', 'Backward', 'Unlock', 'Delete'])
  expect(buttons[3]!['aria-label']).toBe('Unlock Headline')
  expect(buttons.map((b) => Boolean(b.disabled))).toEqual([true, true, true, false, true])
  expect(textContent(root)).not.toContain('Locked by its group')

  // Switch to a layer that is not locked itself, only inside a locked group.
  selectOne({ id: 'n2', name: 'Caption', locked: false })
  editor.graph.closest.mockImplementation((_id, predicate) => {
    const group = { id: 'g1', locked: true }
    return predicate(group) ? group : undefined
  })
  editor.state.sceneVersion++
  await nextTick()

  buttons = findAll(root, (n) => n.tag === 'button')
  expect(buttons).toHaveLength(5)
  expect(buttons.map((b) => Boolean(b.disabled))).toEqual([true, true, true, true, true])
  const hint = findAll(root, (n) => n.class === 'selection-hint')[0]!
  expect(textContent(hint)).toBe('Locked by its group')

  app.unmount()
})

test('Delete shows a status notice with Undo that calls undoAction and hides the notice', async () => {
  resetFixture()
  selectOne({ id: 'n1', name: 'Headline' })
  editor.deleteSelected.mockImplementation(() => clearSelection())
  const { app, root } = mountActions()

  const deleteButton = findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Delete Headline')[0]!
  click(deleteButton)
  await nextTick()

  expect(editor.deleteSelected).toHaveBeenCalledTimes(1)
  const status = findAll(root, (n) => n.role === 'status')[0]!
  expect(textContent(status)).toBe('Deleted Headline')
  const undoButton = findAll(root, (n) => n.tag === 'button' && textContent(n).trim() === 'Undo')[0]!
  expect(undoButton.class).toBe('button-quiet')

  click(undoButton)
  await nextTick()
  expect(editor.undoAction).toHaveBeenCalledTimes(1)
  expect(findAll(root, (n) => n.role === 'status')).toHaveLength(0)
  expect(findAll(root, (n) => n.role === 'group')).toHaveLength(0)

  // Selecting another layer after a delete also clears the notice.
  selectOne({ id: 'n2', name: 'Subhead' })
  await nextTick()
  const deleteSecond = findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Delete Subhead')[0]!
  click(deleteSecond)
  await nextTick()
  expect(textContent(findAll(root, (n) => n.role === 'status')[0])).toBe('Deleted Subhead')

  selectOne({ id: 'n3', name: 'Body' })
  await nextTick()
  expect(findAll(root, (n) => n.role === 'status')).toHaveLength(0)
  clearSelection()
  await nextTick()
  expect(findAll(root, (n) => n.role === 'status')).toHaveLength(0)

  app.unmount()
})

test('a throwing editor method logs once, shows an inline error, and Retry calls it again', async () => {
  resetFixture()
  selectOne({ id: 'n1', name: 'Headline' })
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  editor.duplicateSelected.mockImplementationOnce(() => { throw new Error('read only') })
  const { app, root } = mountActions()

  const duplicateButton = findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Duplicate Headline')[0]!
  click(duplicateButton)
  await nextTick()

  expect(errorSpy).toHaveBeenCalledTimes(1)
  expect(errorSpy).toHaveBeenCalledWith('design.selection_actions.failed', expect.any(Error))
  const alert = findAll(root, (n) => n.role === 'alert')[0]!
  expect(textContent(alert)).toContain('Couldn’t duplicate.')
  expect(findAll(alert, (n) => n.tag === 'svg')).toHaveLength(1)

  const retryButton = findAll(alert, (n) => n.tag === 'button' && textContent(n).trim() === 'Retry')[0]!
  click(retryButton)
  await nextTick()

  expect(editor.duplicateSelected).toHaveBeenCalledTimes(2)
  expect(findAll(root, (n) => n.role === 'alert')).toHaveLength(0)

  // A failing delete never shows the deleted notice and Retry completes it.
  editor.deleteSelected
    .mockImplementationOnce(() => { throw new Error('locked library') })
    .mockImplementationOnce(() => clearSelection())
  const deleteButton = findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Delete Headline')[0]!
  click(deleteButton)
  await nextTick()

  expect(findAll(root, (n) => n.role === 'status')).toHaveLength(0)
  const deleteAlert = findAll(root, (n) => n.role === 'alert')[0]!
  expect(textContent(deleteAlert)).toContain('Couldn’t delete.')
  const retryDelete = findAll(deleteAlert, (n) => n.tag === 'button' && textContent(n).trim() === 'Retry')[0]!
  click(retryDelete)
  await nextTick()

  expect(editor.deleteSelected).toHaveBeenCalledTimes(2)
  expect(textContent(findAll(root, (n) => n.role === 'status')[0])).toBe('Deleted Headline')

  app.unmount()
})
