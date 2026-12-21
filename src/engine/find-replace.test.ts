import { createEditor } from '@open-pencil/core'
import { expect, test, vi } from 'vitest'
import { findTextMatches, focusTextMatch, replaceTextMatches } from './find-replace.ts'

test('search visits text in page, tree and character order and can stay on one page', () => {
  const { graph, state } = createEditor()
  const pageId = state.currentPageId
  const frame = graph.createNode('FRAME', pageId, { name: 'cat' })
  const last = graph.createNode('TEXT', pageId, { text: 'cat' })
  const nested = graph.createNode('TEXT', frame.id, { name: 'Title', text: '🐈cat cat' })
  const second = graph.addPage('Back')
  const back = graph.createNode('TEXT', second.id, { text: 'cat' })
  const matches = findTextMatches(graph, 'cat')
  expect(matches.map(match => match.nodeId)).toEqual([nested.id, nested.id, last.id, back.id])
  expect(matches[0]).toEqual({ pageId, nodeId: nested.id, nodeName: 'Title', start: 2, end: 5, locked: false })
  expect(findTextMatches(graph, 'cat', { pageId: second.id })).toEqual(matches.slice(3))
  expect(findTextMatches(graph, '')).toEqual([])
})

test('queries are literal, optionally case sensitive, with Unicode word boundaries', () => {
  const { graph, state } = createEditor()
  graph.createNode('TEXT', state.currentPageId, { text: 'Cat cat category café écat cat2 cat_ cat. [.*]+' })
  expect(findTextMatches(graph, 'cat', { matchCase: true })).toHaveLength(6)
  expect(findTextMatches(graph, 'cat', { wholeWord: true }).map(match => match.start)).toEqual([0, 4, 37])
  expect(findTextMatches(graph, 'caf', { wholeWord: true })).toHaveLength(0)
  expect(findTextMatches(graph, 'CAFÉ', { wholeWord: true })).toHaveLength(1)
  expect(findTextMatches(graph, '[.*]+')).toHaveLength(1)
})

test('hidden layers and descendants are omitted, locked matches are counted and left alone', () => {
  const editor = createEditor()
  const { graph, state } = editor
  const hidden = graph.createNode('FRAME', state.currentPageId, { visible: false })
  graph.createNode('TEXT', hidden.id, { text: 'cat' })
  graph.createNode('TEXT', state.currentPageId, { text: 'cat', visible: false })
  const locked = graph.createNode('TEXT', state.currentPageId, { text: 'cat cat', locked: true })
  const group = graph.createNode('FRAME', state.currentPageId, { locked: true })
  const child = graph.createNode('TEXT', group.id, { text: 'cat' })
  const matches = findTextMatches(graph, 'cat')
  expect(matches.map(match => match.locked)).toEqual([true, true, true])
  expect(replaceTextMatches(editor, matches, '', 'Replace all')).toEqual({ replaced: 0, skippedLocked: 3 })
  expect(locked.text).toBe('cat cat')
  expect(child.text).toBe('cat')
  expect(editor.undo.canUndo).toBe(false)
})

test('Replace inherits the first character style, keeps surrounding runs and undoes in one step', () => {
  const editor = createEditor()
  const bold = { fontWeight: 700 }
  const italic = { italic: true }
  const red = { fills: [{ type: 'SOLID' as const, visible: true, opacity: 1, color: { r: 1, g: 0, b: 0, a: 1 } }] }
  const styleRuns = [
    { start: 0, length: 3, style: bold },
    { start: 4, length: 1, style: italic },
    { start: 8, length: 3, style: red },
  ]
  const node = editor.graph.createNode('TEXT', editor.state.currentPageId, { text: 'one cat two', styleRuns })
  replaceTextMatches(editor, findTextMatches(editor.graph, 'cat'), 'kitten', 'Replace')
  expect(node.text).toBe('one kitten two')
  expect(node.styleRuns).toEqual([
    { start: 0, length: 3, style: bold },
    { start: 4, length: 6, style: italic },
    { start: 11, length: 3, style: red },
  ])
  editor.undoAction()
  expect(editor.graph.getNode(node.id)).toMatchObject({ text: 'one cat two', styleRuns })
})

test('Replace all updates each layer once and one undo restores all pages and selection', () => {
  const editor = createEditor()
  const { graph, state } = editor
  const first = graph.createNode('TEXT', state.currentPageId, { text: 'cat and cat' })
  const other = graph.createNode('TEXT', graph.addPage('Back').id, { text: 'cat' })
  editor.select([first.id])
  const update = vi.spyOn(editor, 'updateNodeWithUndo')
  const matches = findTextMatches(graph, 'cat')
  graph.updateNode(other.id, { locked: true })
  expect(replaceTextMatches(editor, matches, 'kitten', 'Replace all')).toEqual({ replaced: 2, skippedLocked: 1 })
  expect(other.text).toBe('cat')
  expect(first.text).toBe('kitten and kitten')
  expect(update).toHaveBeenCalledTimes(1)
  editor.undoAction()
  graph.updateNode(other.id, { locked: false })
  replaceTextMatches(editor, findTextMatches(graph, 'cat'), '', 'Replace all')
  expect(graph.getNode(first.id)?.text).toBe(' and ')
  expect(graph.getNode(other.id)?.text).toBe('')
  editor.undoAction()
  expect(graph.getNode(first.id)?.text).toBe('cat and cat')
  expect(graph.getNode(other.id)?.text).toBe('cat')
  expect(state.selectedIds).toEqual(new Set([first.id]))
  expect(editor.undo.canUndo).toBe(false)
})

test('focus switches to the matching page before selecting and zooming', async () => {
  const editor = createEditor()
  const page = editor.graph.addPage('Back')
  const node = editor.graph.createNode('TEXT', page.id, { text: 'cat' })
  const zoom = vi.spyOn(editor, 'zoomToSelection').mockImplementation(() => {
    expect(editor.state.currentPageId).toBe(page.id)
    expect(editor.state.selectedIds).toEqual(new Set([node.id]))
  })
  await focusTextMatch(editor, findTextMatches(editor.graph, 'cat')[0]!)
  expect(zoom).toHaveBeenCalledOnce()
})
