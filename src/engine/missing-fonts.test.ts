import { createEditor } from '@open-pencil/core'
import { headlessRenderer } from '@open-pencil/core/io/formats/raster'
import { installTextMeasurer } from '@open-pencil/core/layout'
import { fontManager } from '@open-pencil/core/text'
import { SceneGraph } from '@open-pencil/scene-graph'
import { getSharedStyles, internalCanvas, newSharedStyleId } from '@open-pencil/scene-graph/shared-styles'
import { expect, onTestFinished, test } from 'vitest'
import { openFigBytes, serializeDocument } from './document-io.ts'
import { findTextMatches, replaceTextMatches } from './find-replace.ts'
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
  expect(availableFontFamilies()).toEqual(['Inter', 'Noto Naskh Arabic', ...Object.keys(fontCatalogue)].sort())
})

async function onlyRegularLoads() {
  await fontManager.loadFont('Poppins', 'Regular')
  fontManager.setHostFontLoader(async () => null)
  onTestFinished(useLocalFonts)
}

test('only the missing Poppins Bold changes and saves, leaving Regular alone', async () => {
  const editor = createEditor()
  const { graph, state } = editor
  await onlyRegularLoads()
  graph.createNode('TEXT', state.currentPageId, { text: 'Regular', fontFamily: 'Poppins' })
  const bold = graph.createNode('TEXT', state.currentPageId, { text: 'Bold', fontFamily: 'Poppins', fontWeight: 700 })
  expect(await findMissingFonts(graph)).toMatchObject([{ family: 'Poppins', styles: ['Bold'], nodeIds: [bold.id] }])
  const result = await replaceMissingFont(editor, 'Poppins', 'Inter')
  await openFigBytes(editor, await serializeDocument(editor))
  expect(editor.graph.getChildren(state.currentPageId).map(node => node.fontFamily)).toEqual(['Poppins', 'Inter'])
  expect(result).toEqual({ updatedNodes: 1, skippedLocked: 0 })
})

test('a locked Regular copy stays in Poppins when only its component reports missing Bold', async () => {
  const editor = createEditor()
  await onlyRegularLoads()
  const original = editor.graph
  const component = original.createNode('COMPONENT', editor.state.currentPageId)
  original.createNode('TEXT', component.id, { text: 'Sale', fontFamily: 'Poppins', fontWeight: 700 })
  original.createInstance(component.id, editor.state.currentPageId)
  await openFigBytes(editor, await serializeDocument(editor))
  const { graph, state } = editor
  const layers = graph.getChildren(state.currentPageId)
  const source = graph.getChildren(layers.find(node => node.type === 'COMPONENT')!.id)[0]!
  const instance = layers.find(node => node.type === 'INSTANCE')!
  const copy = graph.getChildren(instance.id)[0]!
  expect(copy).toMatchObject({ fontFamily: 'Poppins', fontWeight: 700 })
  editor.updateNodeWithUndo(copy.id, { fontWeight: 400, fontStyle: null })
  editor.updateNodeWithUndo(instance.id, { locked: true })
  editor.flushComponentSync()
  expect(await findMissingFonts(graph)).toMatchObject([{ family: 'Poppins', styles: ['Bold'], nodeIds: [source.id] }])
  expect(await replaceMissingFont(editor, 'Poppins', 'Inter')).toEqual({ updatedNodes: 1, skippedLocked: 0 })
  editor.flushComponentSync()
  expect(source.fontFamily).toBe('Inter')
  const regular = { fontFamily: 'Poppins', fontWeight: 400 }
  expect(copy).toMatchObject(regular)
  editor.undoAction()
  editor.flushComponentSync()
  expect(source.fontFamily).toBe('Poppins')
  editor.redoAction()
  editor.flushComponentSync()
  expect(copy).toMatchObject(regular)
  await openFigBytes(editor, await serializeDocument(editor))
  const saved = editor.graph.getChildren(state.currentPageId).find(node => node.locked)!
  expect(editor.graph.getChildren(saved.id)[0]).toMatchObject(regular)
})

test('runs inheriting a family keep their own available face or replace their missing one', async () => {
  const editor = createEditor()
  const { graph, state } = editor
  await onlyRegularLoads()
  const mixed = (fontWeight: number, runWeight: number) => graph.createNode('TEXT', state.currentPageId, {
    text: 'Mixed', fontFamily: 'Poppins', fontWeight,
    styleRuns: [{ start: 0, length: 2, style: { fontWeight: runWeight } }],
  })
  const regular = mixed(400, 700)
  const bold = mixed(700, 400)
  expect(await findMissingFonts(graph)).toMatchObject([{ family: 'Poppins', styles: ['Bold'] }])
  await replaceAllMissingFonts(editor, new Map([['Poppins', 'Inter']]))
  expect(regular).toMatchObject({ fontFamily: 'Poppins', styleRuns: [{ style: { fontFamily: 'Inter' } }] })
  expect(bold).toMatchObject({ fontFamily: 'Inter', styleRuns: [{ style: { fontFamily: 'Poppins' } }] })
  expect(await findMissingFonts(graph)).toEqual([])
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

test('Find and replace preserves imported path lettering when its font is missing', async () => {
  const { editor, text } = await curvedText()
  const original = structuredClone({ text: text.text, textPathData: text.textPathData, derivedTextGlyphs: text.derivedTextGlyphs })
  const matches = findTextMatches(editor.graph, 'Sale')
  expect(matches).toHaveLength(1)
  const result = replaceTextMatches(editor, matches, 'Deal', 'Replace')
  expect(editor.graph.getNode(text.id)).toMatchObject(original)
  expect(result.replaced).toBe(0)
  expect(result.skippedPaths).toEqual(new Set([text.id]))
  expect(editor.undo.canUndo).toBe(false)
  await replaceMissingFont(editor, missing, 'Inter')
  expect(replaceTextMatches(editor, findTextMatches(editor.graph, 'Sale'), 'Deal', 'Replace').replaced).toBe(1)
  expect(text.text).toBe('Deal')
  expect(text.textPathData).toEqual(original.textPathData)
  expect(text.derivedTextGlyphs).toHaveLength(4)
})

async function curvedText() {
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
  return { editor, state, text, network }
}

test('Replace all keeps the space between separately styled words on a curve', async () => {
  const { editor, text } = await curvedText()
  const caption = editor.graph.createNode('TEXT', editor.state.currentPageId, { text: 'Caption', fontFamily: missing })
  editor.graph.updateNode(text.id, {
    text: 'Big Sale', fontFamily: 'Inter', derivedTextGlyphs: text.derivedTextGlyphs,
    styleRuns: [
      { start: 0, length: 3, style: { fontFamily: missing } },
      { start: 4, length: 4, style: { fontFamily: 'Other Fake' } },
    ],
  })
  await replaceAllMissingFonts(editor, new Map([[missing, 'Lora'], ['Other Fake', 'Poppins']]))
  expect(caption.fontFamily).toBe('Lora')
  expect(text.derivedTextGlyphs).toHaveLength(8)
  expect(text.derivedTextGlyphs![3]!.advance).toBeGreaterThan(0)
})

test('two missing families on a curve can be replaced one at a time', async () => {
  const { editor, text } = await curvedText()
  editor.graph.updateNode(text.id, {
    derivedTextGlyphs: text.derivedTextGlyphs,
    styleRuns: [{ start: 2, length: 2, style: { fontFamily: 'Other Fake' } }],
  })
  await replaceMissingFont(editor, missing, 'Lora')
  expect(text.fontFamily).toBe('Lora')
  expect(await findMissingFonts(editor.graph)).toMatchObject([{ family: 'Other Fake' }])
  expect(text.derivedTextGlyphs).toHaveLength(4)
  const first = text.derivedTextGlyphs![0]!.commandsBlob
  await replaceMissingFont(editor, 'Other Fake', 'Poppins')
  expect(await findMissingFonts(editor.graph)).toEqual([])
  expect(text.derivedTextGlyphs![0]!.commandsBlob).toEqual(first)
  expect(text.styleRuns[0]!.style.fontFamily).toBe('Poppins')
})

test('styled runs share the available curve length through save and reopen', async () => {
  const { editor, text, state } = await curvedText()
  editor.graph.updateNode(text.id, {
    text: 'W'.repeat(20), textPathData: { ...text.textPathData!, startSegment: 0 },
    derivedTextGlyphs: text.derivedTextGlyphs,
    styleRuns: [{ start: 0, length: 8, style: { fontFamily: missing, fontWeight: 700 } }],
  })
  await replaceMissingFont(editor, missing, 'Inter')
  const count = text.derivedTextGlyphs!.length
  expect(count).toBeGreaterThan(8)
  expect(count).toBeLessThan(text.text.length)
  await openFigBytes(editor, await serializeDocument(editor))
  const saved = editor.graph.getChildren(state.currentPageId)[0]!
  expect(saved.text).toBe('W'.repeat(20))
  expect(new Set(saved.derivedTextGlyphs!.map(glyph => glyph.x)).size).toBe(count)
})

test('a run-only replacement redraws its part of a curve in the chosen face', async () => {
  const { editor, text } = await curvedText()
  const { graph } = editor
  graph.updateNode(text.id, {
    fontFamily: 'Inter', derivedTextGlyphs: text.derivedTextGlyphs,
    styleRuns: [{ start: 1, length: 2, style: { fontFamily: missing } }],
  })
  await replaceMissingFont(editor, missing, 'Lora')
  expect(text.styleRuns[0]!.style.fontFamily).toBe('Lora')
  expect(text.derivedTextGlyphs).toHaveLength(4)
  const outlines = text.derivedTextGlyphs!.map(glyph => glyph.commandsBlob)
  editor.undoAction()
  expect(text.derivedTextGlyphs).toHaveLength(1)
  await replaceMissingFont(editor, missing, 'Inter')
  const other = text.derivedTextGlyphs!.map(glyph => glyph.commandsBlob)
  expect(other[0]).toEqual(outlines[0])
  expect(other[1]).not.toEqual(outlines[1])
  expect(other[3]).toEqual(outlines[3])
})

test('a replacement redraws the lettering on the imported curve and saves it as path text', async () => {
  const { editor, state, text, network } = await curvedText()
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

test('a locked instance keeps its shared text style when its component changes font and saves', async () => {
  const editor = createEditor()
  const { graph, state } = editor
  const style = graph.createNode('TEXT', internalCanvas(graph).id, {
    name: 'Heading', sharedStyleType: 'TEXT', internalOnly: true, fontFamily: missing,
  })
  const textStyleId = newSharedStyleId()
  style.source.id = textStyleId
  const component = graph.createNode('COMPONENT', state.currentPageId)
  const title = graph.createNode('TEXT', component.id, { text: 'Sale', fontFamily: missing, textStyleId })
  const instance = graph.createInstance(component.id, state.currentPageId, { locked: true })!
  const copy = graph.getChildren(instance.id)[0]!
  expect(copy.textStyleId).toBe(textStyleId)
  await replaceMissingFont(editor, missing, 'Inter')
  editor.flushComponentSync()
  expect(title).toMatchObject({ fontFamily: 'Inter', textStyleId: null })
  expect(copy).toMatchObject({ fontFamily: missing, textStyleId })
  await openFigBytes(editor, await serializeDocument(editor))
  const saved = editor.graph.getChildren(state.currentPageId).find(node => node.locked)!
  const [heading] = getSharedStyles(editor.graph, 'text')
  expect(heading?.name).toBe('Heading')
  expect(editor.graph.getChildren(saved.id)[0]).toMatchObject({ fontFamily: missing, textStyleId: heading!.id })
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
