import { createEditor } from '@open-pencil/core'
import { expect, test } from 'vitest'
import { openFigBytes, serializeDocument } from './document-io.ts'
import { fontCatalogue } from './font-catalogue.ts'
import { availableFontFamilies, findMissingFonts, replaceMissingFont, replaceAllMissingFonts } from './missing-fonts.ts'
import { useLocalFonts } from './node-fonts.ts'

useLocalFonts()

const missing = 'Helvetica Neue Fake'

test('the first scan loads bundled and catalogue faces before reporting issues', async () => {
  const { graph, state } = createEditor()
  for (const fontFamily of ['Inter', 'Poppins', 'DM Sans']) {
    graph.createNode('TEXT', state.currentPageId, { text: 'Hello', fontFamily })
  }
  expect(await findMissingFonts(graph)).toEqual([])
  expect(availableFontFamilies()).toEqual(['Inter', ...Object.keys(fontCatalogue)].sort())
})

function design() {
  const editor = createEditor()
  const { graph } = editor
  const title = graph.createNode('TEXT', editor.state.currentPageId, {
    name: 'Title', text: 'Sale', fontFamily: missing, fontStyle: 'Regular',
    styleRuns: [{ start: 0, length: 2, style: { fontFamily: missing, fontStyle: 'Bold', fontWeight: 700 } }],
  })
  const caption = graph.createNode('TEXT', graph.addPage('Back').id, {
    name: 'Caption', text: 'Half off', fontFamily: 'Inter', fontStyle: 'Regular',
    styleRuns: [{ start: 0, length: 4, style: { fontFamily: missing, fontStyle: 'Bold', fontWeight: 700 } }],
  })
  return { editor, graph, title, caption }
}

test('a missing family is grouped across pages and runs and counts each layer once', async () => {
  const { graph, title, caption } = design()
  const issues = await findMissingFonts(graph)
  expect(issues).toHaveLength(1)
  expect(issues[0]!.family).toBe(missing)
  expect(issues[0]!.styles.sort()).toEqual(['Bold', 'Regular'])
  expect(issues[0]!.nodeIds.sort()).toEqual([title.id, caption.id].sort())
  expect(issues[0]!.nodeNames.sort()).toEqual(['Caption', 'Title'])
})

test('one undo restores the layer and runs across pages, skipping locks on the layer or its parent', async () => {
  const { editor, graph, title, caption } = design()
  const pageId = editor.state.currentPageId
  const locked = graph.createNode('TEXT', pageId, { text: 'Locked', fontFamily: missing, locked: true })
  const frame = graph.createNode('FRAME', pageId, { locked: true })
  const child = graph.createNode('TEXT', frame.id, { text: 'Child', fontFamily: missing })
  expect(await replaceMissingFont(editor, missing, 'Poppins')).toEqual({ updatedNodes: 2, skippedLocked: 2 })
  expect(graph.getNode(title.id)).toMatchObject({ fontFamily: 'Poppins', fontStyle: null })
  expect(graph.getNode(caption.id)).toMatchObject({ fontFamily: 'Inter', fontStyle: 'Regular' })
  for (const layer of [title, caption]) {
    expect(graph.getNode(layer.id)?.styleRuns[0]?.style).toMatchObject({ fontFamily: 'Poppins', fontStyle: null, fontWeight: 700 })
  }
  expect((await findMissingFonts(graph))[0]?.nodeIds.sort()).toEqual([locked.id, child.id].sort())
  expect(editor.undo.peekUndo()?.label).toBe(`Replace font ${missing}`)
  editor.undoAction()
  expect(graph.getNode(title.id)).toMatchObject({ fontFamily: missing, fontStyle: 'Regular' })
  for (const layer of [title, caption]) {
    expect(graph.getNode(layer.id)?.styleRuns[0]?.style).toMatchObject({ fontFamily: missing, fontStyle: 'Bold' })
  }
})

test('Replace all applies different choices to the same layer in one step', async () => {
  const { graph, editor, caption } = design()
  graph.updateNode(caption.id, { fontFamily: 'Other Fake' })
  await replaceAllMissingFonts(editor, new Map([[missing, 'Poppins'], ['Other Fake', 'DM Sans']]))
  expect(await findMissingFonts(graph)).toEqual([])
  expect(graph.getNode(caption.id)).toMatchObject({ fontFamily: 'DM Sans', styleRuns: [{ style: { fontFamily: 'Poppins' } }] })
  editor.undoAction()
  expect(await findMissingFonts(graph)).toHaveLength(2)
})

test('opening a .fig finds a missing font even when it only appears on a later page', async () => {
  const source = createEditor()
  source.graph.createNode('TEXT', source.state.currentPageId, { text: 'Cover', fontFamily: 'Inter' })
  source.graph.createNode('TEXT', source.graph.addPage('Inside').id, { text: 'Inside', fontFamily: missing })
  const editor = createEditor()
  await openFigBytes(editor, await serializeDocument(source))
  expect(await findMissingFonts(editor.graph)).toMatchObject([{ family: missing }])
  expect(await replaceMissingFont(editor, missing, 'Inter')).toEqual({ updatedNodes: 1, skippedLocked: 0 })
  expect(await findMissingFonts(editor.graph)).toEqual([])
})
