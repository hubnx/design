// Rule: a picture no layer shows stays out of a .fig, while the open document keeps it for Undo.
import type { Editor } from '@open-pencil/core'
import { exportFigFile, isFigPagePending, parseFigFile, populateFigPage } from '@open-pencil/core/io/formats/fig'
import { stillFramePaint } from '@open-pencil/scene-graph/paints'
import { expect, onTestFinished, test } from 'vitest'
import { openFigBytes, serializeDocument } from './document-io.ts'
import { exportDesign } from './export.ts'
import { createDesignEditor } from './index.ts'

const picture = (id: number) => new Uint8Array([137, 80, 78, 71, id])

async function picturesIn(bytes: Uint8Array) {
  return [...(await parseFigFile(bytes.slice().buffer, { populate: 'all' })).images.keys()].sort()
}

const writers = [
  ['saved', serializeDocument],
  ['downloaded', async (editor: Editor) =>
    (await exportDesign(editor, { format: 'fig', scope: 'document' })).data as Uint8Array],
] as const

test.each(writers)('a replaced picture is left out of the %s .fig and Undo brings it back', async (_, write) => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const old = editor.storeImage(picture(1))
  const layer = graph.createNode('RECTANGLE', page.id, { fills: [stillFramePaint(old)] })
  const second = editor.graph.createNode('CANVAS', graph.rootId, { name: 'Second' })
  const elsewhere = editor.storeImage(picture(2))
  graph.createNode('RECTANGLE', second.id, { fills: [stillFramePaint(elsewhere)] })
  const next = editor.storeImage(picture(3))
  editor.updateNodeWithUndo(layer.id, { fills: [stillFramePaint(next)] }, 'Replace picture')

  const bytes = await write(editor)
  expect(await picturesIn(bytes)).toEqual([elsewhere, next].sort())
  expect((await parseFigFile(bytes.slice().buffer, { populate: 'all' })).getPages()).toHaveLength(2)
  expect(graph.images.size).toBe(3)
  editor.undoAction()
  expect(graph.getNode(layer.id)?.fills[0]?.imageHash).toBe(old)
  expect(await picturesIn(await write(editor))).toEqual([elsewhere, old].sort())
})

// The engine copies the list of pictures right after it has written the layers, and compresses the file after that.
function onceLayersAreWritten({ images }: Editor['graph'], run: () => void) {
  const iterate = images[Symbol.iterator].bind(images)
  images[Symbol.iterator] = () => {
    images[Symbol.iterator] = iterate
    run()
    return iterate()
  }
}

test.each(writers)('Undo while the %s .fig is being written leaves the picture with the layer that is in it', async (_, write) => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const layer = editor.recordEdit({ label: 'Add picture', selection: 'restore' }, () =>
    graph.createNode('RECTANGLE', page.id, { fills: [stillFramePaint(editor.storeImage(picture(1)))] }).id)
  onceLayersAreWritten(graph, () => editor.undoAction())
  const during = await write(editor)
  expect(graph.getNode(layer)).toBeUndefined()
  expect(await picturesIn(during)).toHaveLength(1)
  expect(await picturesIn(await write(editor))).toHaveLength(0)
  // Shown neither when the writing starts nor when it ends, but in between.
  onceLayersAreWritten(graph, () => editor.undoAction())
  const writing = write(editor)
  editor.redoAction()
  expect(await picturesIn(await writing)).toHaveLength(1)
  expect(await picturesIn(await write(editor))).toHaveLength(0)
})

// A picture no layer shows stands for one that only a record the engine can't read uses.
test('every picture a file arrived with stays in it, and one added and removed since goes', async () => {
  const source = createDesignEditor()
  onTestFinished(() => source.editor.dispose())
  const [both, first, second, unread] = [1, 2, 3, 4].map(id => source.editor.storeImage(picture(id)))
  const arrived = [both!, first!, second!, unread!].sort()
  const other = source.graph.createNode('CANVAS', source.graph.rootId, { name: 'Second' })
  source.graph.createNode('RECTANGLE', source.page.id, { name: 'One', fills: [both, first].map(hash => stillFramePaint(hash!)) })
  source.graph.createNode('RECTANGLE', other.id, { name: 'Two', fills: [both, second].map(hash => stillFramePaint(hash!)) })

  const { editor } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  await openFigBytes(editor, await exportFigFile(source.graph))
  const set = (name: string, hashes: string[]) => {
    const layer = [...editor.graph.nodes.values()].find(node => node.name === name)!
    editor.updateNodeWithUndo(layer.id, { fills: hashes.map(hash => stillFramePaint(hash)) }, 'Set pictures')
  }
  const last = editor.graph.getPages()[1]!
  const added = editor.storeImage(picture(5))
  set('One', [added])
  expect(isFigPagePending(editor.graph, last.id)).toBe(true)
  expect(await picturesIn(await serializeDocument(editor))).toEqual([...arrived, added].sort())
  set('One', [])
  populateFigPage(editor.graph, last.id)
  set('Two', [])
  expect(await picturesIn(await serializeDocument(editor))).toEqual(arrived)
})
