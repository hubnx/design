import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor, listLayers, loadTemplateIntoGraph } from './index.ts'
import { useLocalFonts } from './node-fonts.ts'
import { templateTree } from './template-tree.ts'

test('an empty page has no rows', () => {
  expect(listLayers(createDesignEditor().editor)).toEqual([])
})

test('parents precede children and siblings run front to back at every depth', () => {
  const { editor, graph, page } = createDesignEditor()
  const image = { type: 'IMAGE', visible: true, opacity: 1, imageHash: 'photo', color: { r: 0, g: 0, b: 0, a: 1 } } as const
  graph.createNode('RECTANGLE', page.id, { name: 'Back', fills: [{ ...image, visible: false }] })
  const frame = graph.createNode('FRAME', page.id, { name: 'Slide', locked: true })
  graph.createNode('RECTANGLE', frame.id, { name: 'Photo', fills: [image], visible: false })
  const group = graph.createNode('GROUP', frame.id, { name: 'Caption' })
  const text = graph.createNode('TEXT', group.id, { name: 'Headline' })
  graph.createNode('RECTANGLE', group.id, { name: 'Cover', locked: true })

  expect(listLayers(editor)).toMatchObject([
    { name: 'Slide', kind: 'Frame', depth: 0, visible: true, locked: true, lockedByAncestor: false },
    { name: 'Caption', kind: 'Group', depth: 1, locked: false, lockedByAncestor: true },
    { name: 'Cover', kind: 'Shape', depth: 2, locked: true, lockedByAncestor: true },
    { name: 'Headline', kind: 'Text', depth: 2, locked: false, lockedByAncestor: true, selected: false },
    { name: 'Photo', kind: 'Picture', depth: 1, visible: false, lockedByAncestor: true },
    { name: 'Back', kind: 'Shape', depth: 0, lockedByAncestor: false },
  ])
  editor.select([text.id])
  expect(listLayers(editor).filter(row => row.selected).map(row => row.id)).toEqual([text.id])
})

test('a first-on-top auto-layout frame lists its first child in front', () => {
  const { editor, graph, page } = createDesignEditor()
  const frame = graph.createNode('FRAME', page.id, { name: 'Stack', layoutMode: 'VERTICAL', itemReverseZIndex: true })
  graph.createNode('RECTANGLE', frame.id, { name: 'Front' })
  graph.createNode('RECTANGLE', frame.id, { name: 'Back' })
  expect(listLayers(editor).map(row => row.name)).toEqual(['Stack', 'Front', 'Back'])
})

test('the quote slide lists Quotation above the earlier Speaker portrait', async () => {
  const { editor, graph, page } = createDesignEditor()
  useLocalFonts()
  const source = readFileSync('templates/slide-quote.jsx', 'utf8')
  await loadTemplateIntoGraph(graph, page.id, templateTree(source))
  expect(listLayers(editor).map(row => row.name)).toEqual([
    'Quote slide', 'Attribution', 'Role', 'Speaker', 'Quotation', 'Speaker portrait',
  ])
})
