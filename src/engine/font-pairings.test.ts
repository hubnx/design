import { withHeadlessExport } from '@open-pencil/core/io/formats/raster'
import { fontManager } from '@open-pencil/core/text'
import { expect, onTestFinished, test, vi } from 'vitest'
import { applyFontPairingToFrame, FONT_PAIRINGS, insertFontPairing, listFontFamilies } from './font-pairings.ts'
import { useLocalFonts } from './node-fonts.ts'
import { createDesignEditor, openFigBytes, serializeDocument } from './index.ts'
import { fontCatalogue } from './font-catalogue.ts'

function design() {
  const design = createDesignEditor()
  useLocalFonts()
  onTestFinished(() => { design.editor.dispose(); vi.restoreAllMocks() })
  return design
}

test('variable fonts follow the catalogue and bundled Inter, and search narrows the chosen filter', () => {
  const { graph } = design()
  const variable = Object.keys(fontCatalogue).filter(name => fontCatalogue[name]!.some(face => Array.isArray(face.weight)))
  expect(listFontFamilies(graph, { filter: 'variable' }).map(font => font.family)).toEqual([...variable, 'Inter'].sort())
  expect(listFontFamilies(graph, { filter: 'popular' }).map(font => font.family)).toEqual(
    ['Bebas Neue', 'DM Sans', 'Inter', 'Montserrat', 'Playfair Display', 'Poppins'])
  expect(listFontFamilies(graph, { filter: 'all', query: 'pPIn' })).toMatchObject([{ family: 'Poppins', isVariable: false }])
  expect(listFontFamilies(graph, { filter: 'variable', query: 'pPIn' })).toEqual([])
})

test('In this file follows text and styled ranges across pages, excluding other layers and outside fonts', () => {
  const { graph, page } = design()
  const frame = graph.createNode('FRAME', page.id)
  graph.createNode('TEXT', frame.id, { fontFamily: 'Lora' })
  const other = graph.addPage('Back')
  const text = graph.createNode('TEXT', other.id, {
    text: 'Yes', fontFamily: 'Caveat', styleRuns: [{ start: 1, length: 2, style: { fontFamily: 'Poppins' } }],
  })
  const used = () => listFontFamilies(graph, { filter: 'in-file' }).map(font => font.family)
  expect(used()).toEqual(['Caveat', 'Lora', 'Poppins'])
  graph.updateNode(text.id, { fontFamily: 'Outside', styleRuns: [] })
  expect(used()).toEqual(['Lora'])
})

test('all six combinations use only self-hosted families or bundled Inter', () => {
  const hosted = ['Inter', ...Object.keys(fontCatalogue)]
  expect(FONT_PAIRINGS).toHaveLength(6)
  for (const { heading, body } of FONT_PAIRINGS) {
    expect(hosted).toContain(heading.family)
    expect(hosted).toContain(body.family)
  }
})

test.each([
  ['editorial', 'Editorial', 'Playfair Display', 64, 700, 'Lora', 400],
  ['modern-launch', 'Modern launch', 'Space Grotesk', 64, 700, 'DM Sans', 400],
  ['bold-poster', 'Bold poster', 'Montserrat', 64, 800, 'Inter', 400],
  ['friendly-shop', 'Friendly shop', 'Poppins', 60, 700, 'DM Sans', 400],
  ['tall-thumbnail', 'Tall thumbnail', 'Bebas Neue', 84, 400, 'Inter', 600],
  ['handwritten-note', 'Handwritten note', 'Caveat', 68, 700, 'Lora', 400],
] as const)('%s inserts a centred vertical pair with one undo restoring selection', (pairing, name, heading, size, weight, body, bodyWeight) => {
  const { editor, graph, page } = design()
  const previous = graph.createNode('RECTANGLE', page.id)
  editor.select([previous.id])
  editor.setViewportSize(800, 600)
  editor.state.zoom = 2
  editor.state.panX = 40
  editor.state.panY = -20
  const id = insertFontPairing(editor, pairing)
  const frame = graph.getNode(id)!
  expect(editor.getSelectedNode()?.id).toBe(id)
  expect(frame).toMatchObject({ type: 'FRAME', layoutMode: 'VERTICAL', fills: [], itemSpacing: 12 })
  expect(frame.x + frame.width / 2).toBe(180)
  expect(frame.y + frame.height / 2).toBe(160)
  const children = graph.getChildren(id)
  expect(children).toMatchObject([
    { fontFamily: heading, fontSize: size, fontWeight: weight },
    { fontFamily: body, fontSize: 24, fontWeight: bodyWeight },
  ])
  for (const child of children) expect(child).toMatchObject({
    type: 'TEXT', text: expect.stringMatching(/\S/), fills: [expect.objectContaining({ visible: true })],
  })
  expect(children[1]!.y).toBe(children[0]!.height + 12)
  expect(frame.height).toBe(children[1]!.y + children[1]!.height)
  expect(editor.undo.peekUndo()?.label).toBe(`Add ${name} pairing`)
  editor.undoAction()
  expect(graph.getChildren(page.id).map(node => node.id)).toEqual([previous.id])
  expect(editor.getSelectedNode()?.id).toBe(previous.id)
  expect(editor.undo.canUndo).toBe(false)
})

test('apply uses the largest unlocked text and the inclusive 75% cutoff, respecting nested locks and undo', async () => {
  const { editor, graph, page } = design()
  const frame = graph.createNode('FRAME', page.id)
  const nested = graph.createNode('GROUP', frame.id)
  const locked = graph.createNode('GROUP', frame.id, { locked: true })
  const nodes = [
    graph.createNode('TEXT', frame.id, { fontSize: 80 }),
    graph.createNode('TEXT', nested.id, { fontSize: 60 }),
    graph.createNode('TEXT', nested.id, { fontSize: 59 }),
    graph.createNode('TEXT', locked.id, { fontSize: 200 }),
    graph.createNode('TEXT', frame.id, { fontSize: 150, locked: true }),
    graph.createNode('TEXT', page.id),
  ]
  const families = () => nodes.map(node => graph.getNode(node.id)!.fontFamily)
  await applyFontPairingToFrame(editor, frame.id, 'editorial')
  expect(families()).toEqual(['Playfair Display', 'Playfair Display', 'Lora', 'Inter', 'Inter', 'Inter'])
  expect(nodes[2]).toMatchObject({ fontSize: 59, fontWeight: 400 })
  expect(editor.undo.peekUndo()?.label).toBe('Apply font pairing')
  editor.undoAction()
  expect(families()).toEqual(nodes.map(() => 'Inter'))
  expect(editor.undo.canUndo).toBe(false)
})

test('In this file finds the fonts of an unopened page of a .fig without switching pages', async () => {
  const { editor, graph, page } = design()
  graph.createNode('TEXT', page.id, { text: 'Front', fontFamily: 'Lora' })
  graph.createNode('TEXT', graph.addPage('Back').id, { text: 'Back', fontFamily: 'Caveat',
    styleRuns: [{ start: 2, length: 2, style: { fontFamily: 'Poppins' } }] })
  await openFigBytes(editor, await serializeDocument(editor))
  const first = editor.state.currentPageId
  listFontFamilies(editor.graph, { filter: 'all' })
  expect(editor.graph.getChildren(editor.graph.getPages()[1]!.id)).toHaveLength(0)
  expect(listFontFamilies(editor.graph, { filter: 'in-file' }).map(font => font.family)).toEqual(['Caveat', 'Lora', 'Poppins'])
  expect(editor.state.currentPageId).toBe(first)
  expect(editor.undo.canUndo).toBe(false)
})

test('undo restores both dimensions after a new face resizes text outside auto layout', async () => {
  const { editor, graph, page } = design()
  await withHeadlessExport(async (renderer, kit) => {
    editor.setCanvasKit(kit, renderer)
    const frame = graph.createNode('FRAME', page.id)
    const text = graph.createNode('TEXT', frame.id, { text: 'Open late', fontSize: 50, fontWeight: 700,
      italic: true, textAutoResize: 'WIDTH_AND_HEIGHT', width: 105, height: 41 })
    await applyFontPairingToFrame(editor, frame.id, 'friendly-shop')
    await vi.waitFor(() => expect(text.width).not.toBe(105), { timeout: 10_000 })
    expect(text.height).not.toBe(41)
    const resized = { width: text.width, height: text.height }
    editor.undoAction()
    expect(text).toMatchObject({ width: 105, height: 41, fontFamily: 'Inter' })
    expect(editor.undo.canUndo).toBe(false)
    editor.redoAction()
    expect(text).toMatchObject({ ...resized, fontFamily: 'Poppins' })
    editor.removeCanvasRenderer(renderer)
  })
})

test('a missing face in a styled range leaves the entire frame and undo stack untouched', async () => {
  const { editor, graph, page } = design()
  const frame = graph.createNode('FRAME', page.id)
  const title = graph.createNode('TEXT', frame.id, { text: 'Title', fontSize: 50 })
  const body = graph.createNode('TEXT', frame.id, { text: 'Body', fontSize: 12,
    styleRuns: [{ start: 2, length: 2, style: { fontWeight: 700, italic: true } }] })
  const load = fontManager.loadFont.bind(fontManager)
  vi.spyOn(fontManager, 'loadFont').mockImplementation(async (family, style) =>
    family === 'Lora' && style === 'Bold Italic' ? null : load(family, style))
  await expect(Promise.resolve(applyFontPairingToFrame(editor, frame.id, 'editorial'))).rejects.toThrow('Font unavailable')
  expect([title.fontFamily, body.fontFamily]).toEqual(['Inter', 'Inter'])
  expect(editor.undo.canUndo).toBe(false)
})

test('a frame locked while its fonts load stays unchanged', async () => {
  const { editor, graph, page } = design()
  const frame = graph.createNode('FRAME', page.id)
  const title = graph.createNode('TEXT', frame.id, { text: 'Title' })
  const pending = applyFontPairingToFrame(editor, frame.id, 'editorial')
  graph.updateNode(frame.id, { locked: true })
  await pending
  expect(title.fontFamily).toBe('Inter')
  expect(editor.undo.canUndo).toBe(false)
})
