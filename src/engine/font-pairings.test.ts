import { expect, onTestFinished, test } from 'vitest'
import { applyFontPairingToFrame, FONT_PAIRINGS, insertFontPairing, listFontFamilies } from './font-pairings.ts'
import { createDesignEditor } from './index.ts'
import { fontCatalogue } from './font-catalogue.ts'

function design() {
  const design = createDesignEditor()
  onTestFinished(() => design.editor.dispose())
  return design
}

test('variable fonts follow the catalogue and bundled Inter, and search narrows the chosen filter', () => {
  const { graph } = design()
  const variable = Object.keys(fontCatalogue).filter(name => fontCatalogue[name]!.some(face => face.weight === 'variable'))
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

test.each(FONT_PAIRINGS)('$name inserts a centred vertical pair with one undo restoring selection', pairing => {
  const { editor, graph, page } = design()
  const previous = graph.createNode('RECTANGLE', page.id)
  editor.select([previous.id])
  editor.setViewportSize(800, 600)
  editor.state.zoom = 2
  editor.state.panX = 40
  editor.state.panY = -20
  const id = insertFontPairing(editor, pairing.id)
  const frame = graph.getNode(id)!
  expect(editor.getSelectedNode()?.id).toBe(id)
  expect(frame).toMatchObject({ type: 'FRAME', layoutMode: 'VERTICAL', fills: [], itemSpacing: 12 })
  expect(frame.x + frame.width / 2).toBe(180)
  expect(frame.y + frame.height / 2).toBe(160)
  const children = graph.getChildren(id)
  expect(children).toMatchObject([pairing.heading, pairing.body].map(({ family, size, weight }) => ({
    type: 'TEXT', fontFamily: family, fontSize: size, fontWeight: weight, text: expect.stringMatching(/\S/),
    fills: [expect.objectContaining({ visible: true })],
  })))
  expect(children[1]!.y).toBe(children[0]!.height + 12)
  expect(frame.height).toBe(children[1]!.y + children[1]!.height)
  expect(editor.undo.peekUndo()?.label).toBe(`Add ${pairing.name} pairing`)
  editor.undoAction()
  expect(graph.getChildren(page.id).map(node => node.id)).toEqual([previous.id])
  expect(editor.getSelectedNode()?.id).toBe(previous.id)
  expect(editor.undo.canUndo).toBe(false)
})

test('apply uses the largest unlocked text and the inclusive 75% cutoff, respecting nested locks and undo', () => {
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
  applyFontPairingToFrame(editor, frame.id, 'editorial')
  expect(families()).toEqual(['Playfair Display', 'Playfair Display', 'Lora', 'Inter', 'Inter', 'Inter'])
  expect(nodes[2]).toMatchObject({ fontSize: 59, fontWeight: 400 })
  expect(editor.undo.peekUndo()?.label).toBe('Apply font pairing')
  editor.undoAction()
  expect(families()).toEqual(nodes.map(() => 'Inter'))
  expect(editor.undo.canUndo).toBe(false)
})
