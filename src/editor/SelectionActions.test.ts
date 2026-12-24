// @vitest-environment vue-client
// Rule: SelectionActions shows layer actions only for an active non-text-editing selection, commits pending
// edits before acting, respects locks and protected instance scopes, turns verified deletes (including deck
// slides) into a focused one-step Undo notice cleared on document replacement, drops stale errors on any
// selection or lock change, and names Retry with the action and affected layer.
import { createRenderer, h, nextTick } from 'vue'
import { afterEach, expect, test, vi } from 'vitest'
import { click, findAll, textContent } from '../../tests/helpers/mount-component.ts'
import { createDesignEditor, provideEditor } from '../engine/index.ts'
import SelectionActions from './SelectionActions.vue'

type Node = {
  tag?: string
  text?: string
  children: Node[]
  focus: ReturnType<typeof vi.fn>
  [key: string]: unknown
}

function mountActions() {
  vi.stubGlobal('window', {})
  const { editor, graph, page } = createDesignEditor()
  const root: Node = { tag: 'root', children: [], focus: vi.fn() }
  const renderer = createRenderer<Node, Node>({
    createElement: (tag) => ({ tag, children: [], focus: vi.fn() }),
    patchProp(el, key, _, val) { el[key] = val },
    setElementText(el, text) { el.text = text },
    createText: (text) => ({ text, children: [], focus: vi.fn() }),
    createComment: () => ({ children: [], focus: vi.fn() }),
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
  const app = renderer.createApp({
    setup() {
      provideEditor(editor)
      return () => h(SelectionActions)
    },
  })
  app.mount(root)
  return {
    app,
    root,
    editor,
    graph,
    page,
    cleanup() {
      app.unmount()
      editor.dispose()
    },
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('renders nothing when nothing is selected or while editing text', async () => {
  const { root, editor, graph, page, cleanup } = mountActions()
  const text = graph.createNode('TEXT', page.id, { name: 'Headline', text: 'Hi', width: 100, height: 30 })

  expect(findAll(root, (n) => n.role === 'group')).toHaveLength(0)

  editor.select([text.id])
  editor.state.editingTextId = text.id
  await nextTick()
  expect(findAll(root, (n) => n.role === 'group')).toHaveLength(0)

  editor.state.editingTextId = null
  await nextTick()
  expect(findAll(root, (n) => n.role === 'group')).toHaveLength(1)

  cleanup()
})

test('one selected layer shows five named buttons in order and each invokes its editor method once', async () => {
  const { root, editor, graph, page, cleanup } = mountActions()
  const rect = graph.createNode('RECTANGLE', page.id, { name: 'Headline', width: 100, height: 40 })
  editor.select([rect.id])
  await nextTick()

  const duplicateSpy = vi.spyOn(editor, 'duplicateSelected').mockImplementation(() => {})
  const forwardSpy = vi.spyOn(editor, 'bringForward').mockImplementation(() => {})
  const backwardSpy = vi.spyOn(editor, 'sendBackward').mockImplementation(() => {})
  const lockSpy = vi.spyOn(editor, 'toggleLock').mockImplementation(() => {})
  const deleteSpy = vi.spyOn(editor, 'deleteSelected').mockImplementation(() => {})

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
  expect(duplicateSpy).toHaveBeenCalledTimes(1)
  expect(buttons[0]!.focus).toHaveBeenCalledTimes(1)

  click(buttons[1]!)
  expect(forwardSpy).toHaveBeenCalledTimes(1)

  click(buttons[2]!)
  expect(backwardSpy).toHaveBeenCalledTimes(1)

  click(buttons[3]!)
  expect(lockSpy).toHaveBeenCalledTimes(1)

  click(buttons[4]!)
  expect(deleteSpy).toHaveBeenCalledTimes(1)

  cleanup()
})

test('three selected layers hide Forward, Backward and Lock and label Duplicate and Delete for 3 layers', async () => {
  const { root, editor, graph, page, cleanup } = mountActions()
  const a = graph.createNode('RECTANGLE', page.id, { name: 'A', width: 40, height: 40 })
  const b = graph.createNode('RECTANGLE', page.id, { name: 'B', width: 40, height: 40 })
  const c = graph.createNode('RECTANGLE', page.id, { name: 'C', width: 40, height: 40 })
  editor.select([a.id, b.id, c.id])
  await nextTick()

  const buttons = findAll(root, (n) => n.tag === 'button')
  expect(buttons.map((btn) => textContent(btn).trim())).toEqual(['Duplicate', 'Delete'])
  expect(buttons[0]!['aria-label']).toBe('Duplicate 3 layers')
  expect(buttons[1]!['aria-label']).toBe('Delete 3 layers')

  cleanup()
})

test('a self-locked layer leaves only Unlock enabled; a layer under a locked group disables all five and shows a hint', async () => {
  const { root, editor, graph, page, cleanup } = mountActions()
  const headline = graph.createNode('RECTANGLE', page.id, { name: 'Headline', locked: true, width: 100, height: 40 })
  const group = graph.createNode('GROUP', page.id, { name: 'Locked group', locked: true })
  const caption = graph.createNode('RECTANGLE', group.id, { name: 'Caption', locked: false, width: 80, height: 30 })

  editor.select([headline.id])
  await nextTick()

  let buttons = findAll(root, (n) => n.tag === 'button')
  expect(buttons.map((b) => textContent(b).trim())).toEqual(['Duplicate', 'Forward', 'Backward', 'Unlock', 'Delete'])
  expect(buttons[3]!['aria-label']).toBe('Unlock Headline')
  expect(buttons.map((b) => Boolean(b.disabled))).toEqual([true, true, true, false, true])
  expect(textContent(root)).not.toContain('Locked by its group')

  editor.select([caption.id])
  await nextTick()

  buttons = findAll(root, (n) => n.tag === 'button')
  expect(buttons).toHaveLength(5)
  expect(buttons.map((b) => Boolean(b.disabled))).toEqual([true, true, true, true, true])
  const hint = findAll(root, (n) => n.class === 'selection-hint')[0]!
  expect(textContent(hint)).toBe('Locked by its group')

  cleanup()
})

test('Delete shows a focused Undo notice that restores the layer and returns focus, and selecting another layer clears the notice', async () => {
  const { root, editor, graph, page, cleanup } = mountActions()
  const headline = graph.createNode('RECTANGLE', page.id, { name: 'Headline', width: 100, height: 40 })
  const subhead = graph.createNode('RECTANGLE', page.id, { name: 'Subhead', width: 100, height: 40 })
  const body = graph.createNode('RECTANGLE', page.id, { name: 'Body', width: 100, height: 40 })

  editor.select([headline.id])
  await nextTick()

  const deleteButton = findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Delete Headline')[0]!
  click(deleteButton)
  await nextTick()

  expect(graph.getNode(headline.id)).toBeUndefined()
  const status = findAll(root, (n) => n.role === 'status')[0]!
  expect(textContent(status)).toBe('Deleted Headline')
  const undoButton = findAll(root, (n) => n.tag === 'button' && textContent(n).trim() === 'Undo')[0]!
  expect(undoButton.class).toBe('button-quiet')
  expect(undoButton['aria-label']).toBe('Undo delete Headline')
  expect(undoButton.focus).toHaveBeenCalledTimes(1)

  click(undoButton)
  await nextTick()
  expect(graph.getNode(headline.id)?.name).toBe('Headline')
  expect(findAll(root, (n) => n.role === 'status')).toHaveLength(0)
  const restoredDelete = findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Delete Headline')[0]!
  expect(restoredDelete.focus).toHaveBeenCalledTimes(1)

  // Selecting another layer after a delete also clears the notice.
  editor.select([subhead.id])
  await nextTick()
  const deleteSecond = findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Delete Subhead')[0]!
  click(deleteSecond)
  await nextTick()
  expect(textContent(findAll(root, (n) => n.role === 'status')[0])).toBe('Deleted Subhead')

  editor.select([body.id])
  await nextTick()
  expect(findAll(root, (n) => n.role === 'status')).toHaveLength(0)
  editor.clearSelection()
  await nextTick()
  expect(findAll(root, (n) => n.role === 'status')).toHaveLength(0)

  cleanup()
})

test('Delete on a protected instance child never shows a false deletion notice on deselect or undoes an unrelated edit', async () => {
  const { root, editor, graph, page, cleanup } = mountActions()
  const title = graph.createNode('TEXT', page.id, { name: 'Title', text: 'Original', width: 120, height: 30 })
  editor.updateNodeWithUndo(title.id, { name: 'Edited Title' })

  const component = graph.createNode('COMPONENT', page.id, { name: 'Card', width: 200, height: 100 })
  graph.createNode('TEXT', component.id, { name: 'Label', text: 'Buy', width: 80, height: 24 })
  const instance = graph.createInstance(component.id, page.id)!
  const protectedChild = graph.getChildren(instance.id)[0]!

  editor.select([protectedChild.id])
  await nextTick()

  const deleteButton = findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Delete Label')[0]!
  click(deleteButton)
  await nextTick()

  expect(graph.getNode(protectedChild.id)).toBeDefined()
  expect(findAll(root, (n) => n.role === 'status')).toHaveLength(0)

  // Deselecting afterward must not surface a stale deletion notice whose Undo would revert Title.
  editor.clearSelection()
  await nextTick()
  expect(findAll(root, (n) => n.role === 'status')).toHaveLength(0)
  expect(findAll(root, (n) => n.tag === 'button' && textContent(n).trim() === 'Undo')).toHaveLength(0)
  expect(graph.getNode(title.id)?.name).toBe('Edited Title')

  // Mixed selection: only the deletable layer is reported, and Undo restores it.
  editor.select([title.id, protectedChild.id])
  await nextTick()
  const deleteMixed = findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Delete 2 layers')[0]!
  click(deleteMixed)
  await nextTick()

  expect(graph.getNode(title.id)).toBeUndefined()
  expect(graph.getNode(protectedChild.id)).toBeDefined()
  expect(textContent(findAll(root, (n) => n.role === 'status')[0])).toBe('Deleted Edited Title')
  const undoButton = findAll(root, (n) => n.tag === 'button' && textContent(n).trim() === 'Undo')[0]!
  expect(undoButton.focus).toHaveBeenCalledTimes(1)

  click(undoButton)
  await nextTick()

  expect(graph.getNode(title.id)?.name).toBe('Edited Title')
  expect(graph.getNode(protectedChild.id)).toBeDefined()
  expect([...editor.state.selectedIds].sort()).toEqual([title.id, protectedChild.id].sort())
  expect(findAll(root, (n) => n.role === 'status')).toHaveLength(0)
  const restoredDelete = findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Delete 2 layers')[0]!
  expect(restoredDelete.focus).toHaveBeenCalledTimes(1)

  cleanup()
})

test('replacing a failed multi-selection with another of equal size clears Retry, including locked targets', async () => {
  const { root, editor, graph, page, cleanup } = mountActions()
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  const a = graph.createNode('RECTANGLE', page.id, { name: 'A', width: 40, height: 40 })
  const b = graph.createNode('RECTANGLE', page.id, { name: 'B', width: 40, height: 40 })
  const c = graph.createNode('RECTANGLE', page.id, { name: 'C', width: 40, height: 40 })
  const d = graph.createNode('RECTANGLE', page.id, { name: 'D', width: 40, height: 40 })
  const locked = graph.createNode('RECTANGLE', page.id, { name: 'Locked', locked: true, width: 40, height: 40 })

  editor.select([a.id, b.id])
  await nextTick()

  vi.spyOn(editor, 'duplicateSelected').mockImplementationOnce(() => { throw new Error('boom') })
  click(findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Duplicate 2 layers')[0]!)
  await nextTick()

  expect(errorSpy).toHaveBeenCalledTimes(1)
  expect(findAll(root, (n) => n.role === 'alert')).toHaveLength(1)

  // Replace with another unlocked pair of equal size: Retry must clear.
  editor.select([c.id, d.id])
  await nextTick()
  expect(findAll(root, (n) => n.role === 'alert')).toHaveLength(0)

  // Fail again on [c, d], then replace with an equal-size pair containing a locked layer: Retry must clear.
  vi.spyOn(editor, 'deleteSelected').mockImplementationOnce(() => { throw new Error('boom') })
  click(findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Delete 2 layers')[0]!)
  await nextTick()
  expect(findAll(root, (n) => n.role === 'alert')).toHaveLength(1)

  editor.select([locked.id, a.id])
  await nextTick()
  expect(findAll(root, (n) => n.role === 'alert')).toHaveLength(0)

  // Locking a layer in the same failed multi-selection also clears Retry.
  editor.select([a.id, b.id])
  await nextTick()
  vi.spyOn(editor, 'duplicateSelected').mockImplementationOnce(() => { throw new Error('boom') })
  click(findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Duplicate 2 layers')[0]!)
  await nextTick()
  expect(findAll(root, (n) => n.role === 'alert')).toHaveLength(1)

  editor.updateNodeWithUndo(a.id, { locked: true })
  await nextTick()
  expect(findAll(root, (n) => n.role === 'alert')).toHaveLength(0)

  cleanup()
})

test('a throwing editor method logs once, names Retry with the action and layer, and Retry recovers', async () => {
  const { root, editor, graph, page, cleanup } = mountActions()
  const headline = graph.createNode('RECTANGLE', page.id, { name: 'Headline', width: 100, height: 40 })
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  editor.select([headline.id])
  await nextTick()

  const duplicateSpy = vi.spyOn(editor, 'duplicateSelected')
  duplicateSpy.mockImplementationOnce(() => { throw new Error('read only') })
  click(findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Duplicate Headline')[0]!)
  await nextTick()

  expect(errorSpy).toHaveBeenCalledTimes(1)
  expect(errorSpy).toHaveBeenCalledWith('design.selection_actions.failed', expect.any(Error))
  const alert = findAll(root, (n) => n.role === 'alert')[0]!
  expect(textContent(alert)).toContain('Couldn’t duplicate.')
  expect(findAll(alert, (n) => n.tag === 'svg')).toHaveLength(1)

  const retryButton = findAll(alert, (n) => n.tag === 'button' && textContent(n).trim() === 'Retry')[0]!
  expect(retryButton['aria-label']).toBe('Retry duplicate Headline')
  click(retryButton)
  await nextTick()

  expect(duplicateSpy).toHaveBeenCalledTimes(2)
  expect(findAll(root, (n) => n.role === 'alert')).toHaveLength(0)

  // Check spoken Retry labels for reorder, lock/unlock and multi-selection too, plus focus return on Retry.
  editor.select([headline.id])
  await nextTick()
  const forwardButton = findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Bring Headline forward')[0]!
  vi.spyOn(editor, 'bringForward').mockImplementationOnce(() => { throw new Error('fail') })
  click(forwardButton)
  await nextTick()
  const retryForward = findAll(root, (n) => n.tag === 'button' && textContent(n).trim() === 'Retry')[0]!
  expect(retryForward['aria-label']).toBe('Retry bring Headline forward')
  click(retryForward)
  await nextTick()
  expect(forwardButton.focus).toHaveBeenCalledTimes(1)

  vi.spyOn(editor, 'sendBackward').mockImplementationOnce(() => { throw new Error('fail') })
  click(findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Send Headline backward')[0]!)
  await nextTick()
  expect(findAll(root, (n) => n.tag === 'button' && textContent(n).trim() === 'Retry')[0]!['aria-label']).toBe('Retry send Headline backward')

  vi.spyOn(editor, 'toggleLock').mockImplementationOnce(() => { throw new Error('fail') })
  click(findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Lock Headline')[0]!)
  await nextTick()
  expect(findAll(root, (n) => n.tag === 'button' && textContent(n).trim() === 'Retry')[0]!['aria-label']).toBe('Retry lock Headline')

  editor.updateNodeWithUndo(headline.id, { locked: true })
  await nextTick()
  vi.spyOn(editor, 'toggleLock').mockImplementationOnce(() => { throw new Error('fail') })
  click(findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Unlock Headline')[0]!)
  await nextTick()
  expect(findAll(root, (n) => n.tag === 'button' && textContent(n).trim() === 'Retry')[0]!['aria-label']).toBe('Retry unlock Headline')

  editor.updateNodeWithUndo(headline.id, { locked: false })
  const second = graph.createNode('RECTANGLE', page.id, { name: 'Subhead', width: 80, height: 30 })
  editor.select([headline.id, second.id])
  await nextTick()
  vi.spyOn(editor, 'deleteSelected').mockImplementationOnce(() => { throw new Error('fail') })
  click(findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Delete 2 layers')[0]!)
  await nextTick()
  expect(findAll(root, (n) => n.tag === 'button' && textContent(n).trim() === 'Retry')[0]!['aria-label']).toBe('Retry delete 2 layers')

  // A failing delete never shows the deleted notice and Retry completes it and focuses Undo.
  editor.select([headline.id])
  await nextTick()
  const deleteSpy = vi.spyOn(editor, 'deleteSelected')
  deleteSpy.mockClear()
  deleteSpy.mockImplementationOnce(() => { throw new Error('locked library') })
  click(findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Delete Headline')[0]!)
  await nextTick()

  expect(findAll(root, (n) => n.role === 'status')).toHaveLength(0)
  const deleteAlert = findAll(root, (n) => n.role === 'alert')[0]!
  expect(textContent(deleteAlert)).toContain('Couldn’t delete.')
  const retryDelete = findAll(deleteAlert, (n) => n.tag === 'button' && textContent(n).trim() === 'Retry')[0]!
  expect(retryDelete['aria-label']).toBe('Retry delete Headline')
  click(retryDelete)
  await nextTick()

  expect(deleteSpy).toHaveBeenCalledTimes(2)
  expect(textContent(findAll(root, (n) => n.role === 'status')[0])).toBe('Deleted Headline')
  const undoButton = findAll(root, (n) => n.tag === 'button' && textContent(n).trim() === 'Undo')[0]!
  expect(undoButton.focus).toHaveBeenCalledTimes(1)

  // A failing undo also names the affected layer on Retry.
  vi.spyOn(editor, 'undoAction').mockImplementationOnce(() => { throw new Error('undo failed') })
  click(undoButton)
  await nextTick()
  const retryUndo = findAll(root, (n) => n.tag === 'button' && textContent(n).trim() === 'Retry')[0]!
  expect(retryUndo['aria-label']).toBe('Retry undo delete Headline')

  cleanup()
})

test('opening another document clears the previous file’s deletion notice even with an empty selection', async () => {
  const { root, editor, graph, page, cleanup } = mountActions()
  const headline = graph.createNode('RECTANGLE', page.id, { name: 'Headline', width: 100, height: 40 })
  editor.select([headline.id])
  await nextTick()

  click(findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Delete Headline')[0]!)
  await nextTick()
  expect(textContent(findAll(root, (n) => n.role === 'status')[0])).toBe('Deleted Headline')

  const nextDoc = createDesignEditor()
  editor.replaceGraph(nextDoc.graph)
  nextDoc.editor.dispose()
  await nextTick()

  expect(findAll(root, (n) => n.role === 'status')).toHaveLength(0)
  expect(findAll(root, (n) => n.role === 'group')).toHaveLength(0)

  cleanup()
})

function drawFivePointVector(editor: ReturnType<typeof createDesignEditor>['editor']) {
  editor.setTool('PEN')
  for (let at = 0; at < 5; at++) editor.penAddVertex(at * 30 + 10, (at % 2) * 40 + 10)
  editor.penCommit(false)
  editor.setTool('SELECT')
  return editor.getSelectedNode()!
}

test('Delete commits pending vector vertex edits so Undo restores the edited path', async () => {
  const { root, editor, graph, cleanup } = mountActions()
  const vector = drawFivePointVector(editor)
  editor.enterNodeEditMode(vector.id)
  editor.nodeEditSelectVertex(0, false)
  editor.nodeEditDeleteSelected()
  await nextTick()

  expect(editor.state.nodeEditState?.vertices).toHaveLength(4)
  expect(graph.getNode(vector.id)?.vectorNetwork?.vertices).toHaveLength(5)

  const deleteButton = findAll(root, (n) => n.tag === 'button' && String(n['aria-label']).startsWith('Delete '))[0]!
  click(deleteButton)
  await nextTick()

  expect(graph.getNode(vector.id)).toBeUndefined()
  expect(editor.state.nodeEditState).toBeNull()
  const undoButton = findAll(root, (n) => n.tag === 'button' && textContent(n).trim() === 'Undo')[0]!

  click(undoButton)
  await nextTick()

  expect(graph.getNode(vector.id)?.vectorNetwork?.vertices).toHaveLength(4)
  expect(editor.state.nodeEditState).toBeNull()

  cleanup()
})

test('Duplicate commits pending vector vertex edits so the copy matches and undoing Duplicate keeps the edit', async () => {
  const { root, editor, graph, cleanup } = mountActions()
  const vector = drawFivePointVector(editor)
  editor.enterNodeEditMode(vector.id)
  editor.nodeEditSelectVertex(0, false)
  editor.nodeEditDeleteSelected()
  await nextTick()

  expect(editor.state.nodeEditState?.vertices).toHaveLength(4)
  expect(graph.getNode(vector.id)?.vectorNetwork?.vertices).toHaveLength(5)

  const duplicateButton = findAll(root, (n) => n.tag === 'button' && String(n['aria-label']).startsWith('Duplicate '))[0]!
  click(duplicateButton)
  await nextTick()

  expect(editor.state.nodeEditState).toBeNull()
  const copy = editor.getSelectedNode()!
  expect(copy.id).not.toBe(vector.id)
  expect(copy.vectorNetwork?.vertices).toHaveLength(4)
  expect(graph.getNode(vector.id)?.vectorNetwork?.vertices).toHaveLength(4)

  editor.undoAction()
  await nextTick()

  expect(graph.getNode(copy.id)).toBeUndefined()
  expect(graph.getNode(vector.id)?.vectorNetwork?.vertices).toHaveLength(4)

  cleanup()
})

test('deleting a slide from a multi-slide deck still shows a focused Undo notice that restores it', async () => {
  const { root, editor, graph, cleanup } = mountActions()
  const firstSlide = editor.addSlide()!
  const secondSlide = editor.addSlide()!
  const thirdSlide = editor.addSlide()!
  editor.select([firstSlide])
  await nextTick()

  const deleteButton = findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Delete 1')[0]!
  click(deleteButton)
  await nextTick()

  expect(graph.getNode(firstSlide)).toBeUndefined()
  expect([...editor.state.selectedIds]).toEqual([secondSlide])
  expect(textContent(findAll(root, (n) => n.role === 'status')[0])).toBe('Deleted 1')
  const undoButton = findAll(root, (n) => n.tag === 'button' && textContent(n).trim() === 'Undo')[0]!
  expect(undoButton['aria-label']).toBe('Undo delete 1')
  expect(undoButton.focus).toHaveBeenCalledTimes(1)

  click(undoButton)
  await nextTick()

  expect(graph.getNode(firstSlide)).toBeDefined()
  expect([...editor.state.selectedIds]).toEqual([firstSlide])
  expect(findAll(root, (n) => n.role === 'status')).toHaveLength(0)

  // Deleting again and selecting another slide clears the notice.
  click(findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Delete 1')[0]!)
  await nextTick()
  expect(textContent(findAll(root, (n) => n.role === 'status')[0])).toBe('Deleted 1')

  editor.select([thirdSlide])
  await nextTick()
  expect(findAll(root, (n) => n.role === 'status')).toHaveLength(0)

  cleanup()
})

test('Duplicate is disabled for protected instance children alone or mixed with ordinary layers, but enabled for the instance itself', async () => {
  const { root, editor, graph, page, cleanup } = mountActions()
  const component = graph.createNode('COMPONENT', page.id, { name: 'Card', width: 200, height: 100 })
  graph.createNode('TEXT', component.id, { name: 'Label', text: 'Buy', width: 80, height: 24 })
  const instance = graph.createInstance(component.id, page.id)!
  const protectedChild = graph.getChildren(instance.id)[0]!
  const ordinary = graph.createNode('RECTANGLE', page.id, { name: 'Badge', width: 60, height: 30 })

  editor.select([protectedChild.id])
  await nextTick()
  let duplicateButton = findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Duplicate Label')[0]!
  expect(Boolean(duplicateButton.disabled)).toBe(true)
  expect(duplicateButton['aria-description']).toBe('Can’t duplicate inside an instance')

  editor.select([ordinary.id, protectedChild.id])
  await nextTick()
  duplicateButton = findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Duplicate 2 layers')[0]!
  const deleteButton = findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Delete 2 layers')[0]!
  expect(Boolean(duplicateButton.disabled)).toBe(true)
  expect(duplicateButton['aria-description']).toBe('Can’t duplicate inside an instance')
  expect(Boolean(deleteButton.disabled)).toBe(false)

  editor.select([instance.id])
  await nextTick()
  duplicateButton = findAll(root, (n) => n.tag === 'button' && String(n['aria-label']).startsWith('Duplicate '))[0]!
  expect(Boolean(duplicateButton.disabled)).toBe(false)

  editor.select([instance.id, ordinary.id])
  await nextTick()
  duplicateButton = findAll(root, (n) => n.tag === 'button' && n['aria-label'] === 'Duplicate 2 layers')[0]!
  expect(Boolean(duplicateButton.disabled)).toBe(false)

  cleanup()
})
