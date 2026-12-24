// Rule: duplicateSelected and deleteSelected are each one undo step on a real editor, so Delete needs no confirm dialog.
import { describe, expect, test } from 'vitest'
import { createDesignEditor } from './index.ts'

function setupScene() {
  const { editor } = createDesignEditor()
  const frame = editor.graph.createNode('FRAME', editor.state.currentPageId, {
    name: 'Poster',
    width: 800,
    height: 1000,
  })
  const headline = editor.graph.createNode('TEXT', frame.id, {
    name: 'Headline',
    text: 'Spring Market',
    width: 400,
    height: 60,
  })
  return { editor, frame, headline }
}

describe('selection actions against the real editor', () => {
  test('duplicateSelected adds one layer and one undoAction removes it', () => {
    const { editor, frame, headline } = setupScene()
    editor.select([headline.id])

    expect(editor.graph.getChildren(frame.id)).toHaveLength(1)
    editor.duplicateSelected()
    expect(editor.graph.getChildren(frame.id)).toHaveLength(2)

    editor.undoAction()
    const remaining = editor.graph.getChildren(frame.id)
    expect(remaining).toHaveLength(1)
    expect(remaining[0]!.id).toBe(headline.id)
  })

  test('deleteSelected removes the layer and one undoAction brings it back with the same name', () => {
    const { editor, frame, headline } = setupScene()
    editor.select([headline.id])

    editor.deleteSelected()
    expect(editor.graph.getChildren(frame.id)).toHaveLength(0)
    expect(editor.state.selectedIds.size).toBe(0)

    editor.undoAction()
    const restored = editor.graph.getChildren(frame.id)
    expect(restored).toHaveLength(1)
    expect(restored[0]!.name).toBe('Headline')
    expect(restored[0]!.text).toBe('Spring Market')
  })

  test('bringForward, sendBackward and toggleLock each act on the selection and undo cleanly', () => {
    const { editor, frame, headline } = setupScene()
    const badge = editor.graph.createNode('RECTANGLE', frame.id, { name: 'Badge', width: 80, height: 80 })
    editor.select([headline.id])

    expect(editor.graph.getChildren(frame.id).map((n) => n.id)).toEqual([headline.id, badge.id])
    editor.bringForward()
    expect(editor.graph.getChildren(frame.id).map((n) => n.id)).toEqual([badge.id, headline.id])
    editor.sendBackward()
    expect(editor.graph.getChildren(frame.id).map((n) => n.id)).toEqual([headline.id, badge.id])

    editor.toggleLock()
    expect(editor.graph.getNode(headline.id)?.locked).toBe(true)
    editor.undoAction()
    expect(editor.graph.getNode(headline.id)?.locked).toBe(false)
  })
})
