// Rule: a picture no layer shows stays out of a .fig, while the open document keeps it for Undo.
import { parseFigFile } from '@open-pencil/core/io/formats/fig'
import { stillFramePaint } from '@open-pencil/scene-graph/paints'
import { expect, onTestFinished, test } from 'vitest'
import { serializeDocument } from './document-io.ts'
import { exportDesign } from './export.ts'
import { createDesignEditor } from './index.ts'

test.each([
  ['saved', serializeDocument],
  ['downloaded', async (editor: Parameters<typeof serializeDocument>[0]) =>
    (await exportDesign(editor, { format: 'fig', scope: 'document' })).data as Uint8Array],
])('a replaced picture is left out of the %s .fig and Undo brings it back', async (_, write) => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const old = editor.storeImage(new Uint8Array([137, 80, 78, 71, 1]))
  const layer = graph.createNode('RECTANGLE', page.id, { fills: [stillFramePaint(old)] })
  const second = editor.graph.createNode('CANVAS', graph.rootId, { name: 'Second' })
  const elsewhere = editor.storeImage(new Uint8Array([137, 80, 78, 71, 2]))
  graph.createNode('RECTANGLE', second.id, { fills: [stillFramePaint(elsewhere)] })
  const next = editor.storeImage(new Uint8Array([137, 80, 78, 71, 3]))
  editor.updateNodeWithUndo(layer.id, { fills: [stillFramePaint(next)] }, 'Replace picture')

  const bytes = await write(editor)
  const saved = await parseFigFile(bytes.slice().buffer, { populate: 'all' })
  expect([...saved.images.keys()].sort()).toEqual([elsewhere, next].sort())
  expect(saved.getPages()).toHaveLength(2)
  expect(graph.images.size).toBe(3)
  editor.undoAction()
  expect(graph.getNode(layer.id)?.fills[0]?.imageHash).toBe(old)
  const restored = await parseFigFile((await write(editor)).slice().buffer, { populate: 'all' })
  expect([...restored.images.keys()].sort()).toEqual([elsewhere, old].sort())
})
