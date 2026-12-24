import { createEditor } from '@open-pencil/core'
import { headlessRenderer } from '@open-pencil/core/io/formats/raster'
import { installTextMeasurer } from '@open-pencil/core/layout'
import { SceneGraph } from '@open-pencil/scene-graph'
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

test('a replacement redraws the lettering on the imported curve and saves it as path text', async () => {
  const editor = createEditor()
  const { graph, state } = editor
  const network = {
    vertices: [{ x: 0, y: 50 }, { x: 200, y: 50 }],
    segments: [{ start: 0, end: 1, tangentStart: { x: 50, y: -60 }, tangentEnd: { x: -50, y: -60 } }],
    regions: [],
  }
  const box = { x: 0, y: 0, width: 200, height: 50 }
  // Imported path text keeps its original vector blob for export. Let the .fig writer make one.
  const source = createEditor()
  source.graph.createNode('VECTOR', source.state.currentPageId, { ...box, vectorNetwork: network })
  await openFigBytes(source, await serializeDocument(source))
  const vector = source.graph.getChildren(source.state.currentPageId)[0]!
  const seed = graph.createNode('TEXT', state.currentPageId, {
    ...box, text: 'Sale', fontFamily: missing, fontSize: 20,
    textPathData: { network, normalizedSize: { x: 200, y: 50 }, tValue: 0, forward: true },
    textPathBox: box,
    derivedTextGlyphs: [{ x: 0, y: 50, fontSize: 20, commandsBlob: new Uint8Array([0]) }],
  })
  seed.source.fig.rawNodeFields = { vectorData: vector.source.fig.rawNodeFields.vectorData }
  await openFigBytes(editor, await serializeDocument(editor))
  const text = editor.graph.getChildren(state.currentPageId)[0]!
  expect(text.textPathData?.network.segments).toMatchObject(network.segments)
  await replaceMissingFont(editor, missing, 'Lora')
  expect(text.textPathData?.network.segments).toMatchObject(network.segments)
  expect(text.derivedTextGlyphs).toHaveLength(4)
  expect(Math.abs(text.derivedTextGlyphs![0]!.rotation!)).toBeGreaterThan(0)
  expect(text.derivedTextGlyphs![0]!.commandsBlob.length).toBeGreaterThan(1)
  editor.undoAction()
  expect(text.fontFamily).toBe(missing)
  expect(text.derivedTextGlyphs).toHaveLength(1)
  editor.redoAction()
  expect(text.derivedTextGlyphs).toHaveLength(4)
  await openFigBytes(editor, await serializeDocument(editor))
  const saved = editor.graph.getChildren(state.currentPageId)[0]!
  expect(saved.textPathData?.network.segments).toMatchObject(network.segments)
  expect(saved.derivedTextGlyphs).toHaveLength(4)
  expect(saved.fontFamily).toBe('Lora')
})

test('component sync leaves locked copies in their original font through undo and redo', async () => {
  const editor = createEditor()
  const { graph, state } = editor
  const component = graph.createNode('COMPONENT', state.currentPageId)
  const text = graph.createNode('TEXT', component.id, {
    text: 'Sale', fontFamily: missing, styleRuns: [{ start: 0, length: 2, style: { fontFamily: missing } }],
  })
  const locked = graph.createInstance(component.id, state.currentPageId, { locked: true })!
  const copy = graph.getChildren(locked.id)[0]!
  const free = graph.createInstance(component.id, state.currentPageId)!
  editor.flushComponentSync()
  expect(await replaceMissingFont(editor, missing, 'Poppins')).toEqual({ updatedNodes: 2, skippedLocked: 1 })
  function check(family: string) {
    editor.flushComponentSync()
    expect(text.fontFamily).toBe(family)
    expect(graph.getChildren(free.id)[0]!.fontFamily).toBe(family)
    expect(copy.fontFamily).toBe(missing)
    expect(copy.styleRuns[0]!.style.fontFamily).toBe(missing)
  }
  check('Poppins')
  editor.undoAction()
  check(missing)
  editor.redoAction()
  check('Poppins')
  await openFigBytes(editor, await serializeDocument(editor))
  const saved = editor.graph.getChildren(state.currentPageId).find(node => node.locked)!
  expect(editor.graph.getChildren(saved.id)[0]!.fontFamily).toBe(missing)
})

test('one Undo while typing restores all replaced runs and families, leaving the typing intact', async () => {
  const { editor, title, caption } = design()
  const renderer = await headlessRenderer()
  editor.setCanvasKit(renderer.ck, renderer)
  editor.removeCanvasRenderer(renderer)
  editor.startTextEditing(title.id)
  editor.textEditor!.insert('!', title)
  const typed = editor.textEditor!.state!.text
  editor.updateTextEditNode(title.id, { text: typed })
  await replaceMissingFont(editor, missing, 'Poppins')
  editor.undoAction()
  expect(title.fontFamily).toBe(missing)
  expect(title.styleRuns[0]!.style.fontFamily).toBe(missing)
  expect(caption.styleRuns[0]!.style.fontFamily).toBe(missing)
  expect(title.text).toBe(typed)
  expect(editor.state.editingTextId).toBeNull()
  editor.undoAction()
  expect(title.text).toBe('Sale')
})

test('standalone auto-width text measures the new face and undoes its size with the font', async () => {
  const editor = createEditor()
  const renderer = await headlessRenderer()
  const remove = installTextMeasurer((node, width) => renderer.measureTextNode(node, width))
  try {
    const text = editor.graph.createNode('TEXT', editor.state.currentPageId, {
      text: 'WWWW', fontFamily: missing, fontSize: 30, textAutoResize: 'WIDTH_AND_HEIGHT', width: 10,
    })
    await replaceMissingFont(editor, missing, 'Poppins')
    expect(text.width).toBeGreaterThan(10)
    expect(text.width).toBe(renderer.measureTextNode(text)!.width)
    editor.undoAction()
    expect(text.width).toBe(10)
  } finally {
    remove()
  }
})

test('an entirely locked replacement leaves autosave and history alone', async () => {
  const editor = createEditor()
  editor.graph.createNode('TEXT', editor.state.currentPageId, { text: 'Sale', fontFamily: missing, locked: true })
  const version = editor.state.sceneVersion
  expect(await replaceMissingFont(editor, missing, 'Inter')).toEqual({ updatedNodes: 0, skippedLocked: 1 })
  expect(editor.state.sceneVersion).toBe(version)
  expect(editor.undo.canUndo).toBe(false)
})

test('a pending replacement cannot dirty a newly opened document', async () => {
  const { editor } = design()
  const pending = replaceMissingFont(editor, missing, 'Inter')
  editor.replaceGraph(new SceneGraph())
  const version = editor.state.sceneVersion
  await pending
  expect(editor.state.sceneVersion).toBe(version)
  expect(editor.undo.canUndo).toBe(false)
})

test('a replacement dismissed while fonts load leaves the text and history alone', async () => {
  const { editor, title } = design()
  let open = true
  const pending = replaceMissingFont(editor, missing, 'Inter', () => open)
  open = false
  await pending
  expect(title.fontFamily).toBe(missing)
  expect(editor.undo.canUndo).toBe(false)
})

test('an unavailable replacement leaves the original family for retry', async () => {
  const { editor, title } = design()
  await expect(replaceMissingFont(editor, missing, 'Unavailable Fake')).rejects.toThrow()
  expect(title.fontFamily).toBe(missing)
  expect(editor.undo.canUndo).toBe(false)
})

test('locking a layer while the font loads prevents the stale edit', async () => {
  const { editor, graph, title, caption } = design()
  const pending = replaceMissingFont(editor, missing, 'Inter')
  graph.updateNode(title.id, { locked: true })
  await expect(pending).rejects.toThrow('design changed')
  expect(title.fontFamily).toBe(missing)
  expect(caption.styleRuns[0]!.style.fontFamily).toBe(missing)
})
