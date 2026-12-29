import { readFileSync } from 'node:fs'
import type { Fill } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { stillFramePaint } from '@open-pencil/scene-graph/paints'
import { expect, onTestFinished, test } from 'vitest'
import { createDesignEditor, loadTemplateIntoGraph, pageColour, setPageColour } from './index.ts'
import { useLocalFonts } from './node-fonts.ts'
import { templateTree } from './template-tree.ts'

useLocalFonts()
const white = colorToFill('#ffffff')
const gradient: Fill = { ...white, type: 'GRADIENT_LINEAR' }
const picture = stillFramePaint('photo')

function emptyDesign() {
  const design = createDesignEditor()
  onTestFinished(() => design.editor.dispose())
  return design
}

function designWith(fills: Fill[]) {
  const { editor, graph, page } = emptyDesign()
  const frame = graph.createNode('FRAME', page.id, { name: 'Flyer', width: 816, height: 1056, fills })
  return { editor, graph, page, frame }
}

test('only a single top-level frame has a background', () => {
  const { editor, graph, page } = emptyDesign()
  expect(pageColour(editor)).toBeNull()
  expect(() => setPageColour(editor, '#123456')).toThrow()
  const shape = graph.createNode('RECTANGLE', page.id, { fills: [white] })
  expect(pageColour(editor)).toBeNull()
  graph.deleteNode(shape.id)
  graph.createNode('FRAME', page.id, { fills: [white] })
  expect(pageColour(editor)).toEqual({ kind: 'solid', hex: '#ffffff', locked: false })
  graph.createNode('FRAME', page.id, { fills: [] })
  expect(pageColour(editor)).toBeNull()
  expect(() => setPageColour(editor, '#123456')).toThrow()
})

test('a transparent frame takes a solid background at full opacity', () => {
  const { editor, frame } = designWith([])
  expect(pageColour(editor)).toEqual({ kind: 'none', locked: false })
  setPageColour(editor, '#1e3a8a')
  expect(frame.fills).toEqual([colorToFill('#1e3a8a')])
})

test('changing a visible solid keeps its opacity and one named undo restores the fills', () => {
  const fills = [{ ...picture, visible: false }, { ...white, opacity: 0.5 }]
  const { editor, frame } = designWith(fills)
  expect(pageColour(editor)).toEqual({ kind: 'solid', hex: '#ffffff', locked: false })
  setPageColour(editor, '#1e3a8a')
  expect(pageColour(editor)).toEqual({ kind: 'solid', hex: '#1e3a8a', locked: false })
  expect(frame.fills).toEqual([{ ...colorToFill('#1e3a8a'), opacity: 0.5 }])
  expect(editor.undo.stacks.undo.map(step => step.label)).toEqual(['Background #1e3a8a'])
  editor.undoAction()
  expect(frame.fills).toEqual(fills)
})

test.each([
  { what: 'gradient', fills: [gradient] },
  { what: 'picture', fills: [picture] },
  { what: 'several fills', fills: [picture, white] },
])('reports and protects $what', ({ what, fills }) => {
  const { editor, frame } = designWith(fills)
  expect(pageColour(editor)).toEqual({ kind: 'other', what })
  expect(() => setPageColour(editor, '#123456')).toThrow()
  expect(frame.fills).toEqual(fills)
  expect(editor.undo.canUndo).toBe(false)
})

test.each(['VIDEO', 'PATTERN', 'NOISE', 'CUSTOM'] as const)('never offers or replaces a %s fill', type => {
  const { editor, frame } = designWith([{ ...white, type }])
  expect(pageColour(editor)).toBeNull()
  expect(() => setPageColour(editor, '#123456')).toThrow()
  expect(frame.fills[0]?.type).toBe(type)
})

test.each(['frame', 'page'])('rechecks the %s lock before writing', target => {
  const { editor, graph, frame, page } = designWith([white])
  expect(pageColour(editor)).toMatchObject({ locked: false })
  graph.updateNode(target === 'frame' ? frame.id : page.id, { locked: true })
  expect(pageColour(editor)).toEqual({ kind: 'solid', hex: '#ffffff', locked: true })
  expect(() => setPageColour(editor, '#123456')).toThrow()
  expect(frame.fills).toEqual([white])
  expect(editor.undo.canUndo).toBe(false)
})

test('the webinar template opens with an editable background', async () => {
  const { editor, graph, page } = emptyDesign()
  const source = readFileSync('templates/webinar-post.jsx', 'utf8')
  await loadTemplateIntoGraph(graph, page.id, templateTree(source))
  expect(pageColour(editor)).toEqual({ kind: 'solid', hex: '#0f172a', locked: false })
})
