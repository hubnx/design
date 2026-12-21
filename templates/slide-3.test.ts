import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor, type SceneNode } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'
import { templateName } from '../src/engine/template-source.ts'

const facts = {
  agenda: [
    'Club', 'Date', 'Venue', 'Doors time', 'Doors', 'Films time', 'Films',
    'Panel time', 'Panel', 'Vote time', 'Vote',
  ],
  'chart-with-caption': [
    'Source', 'Measure', 'March count', 'March label', 'April count', 'April label',
    'May count', 'May label', 'June count', 'June label', 'July count', 'July label', 'Caption',
  ],
  'pricing-table': [
    'Title', 'Unit', 'Short hire', 'Half day', 'Full day', 'Booking',
    'Solo', 'Solo hour', 'Solo half', 'Solo day',
    'Tandem', 'Tandem hour', 'Tandem half', 'Tandem day',
    'Family', 'Family hour', 'Family half', 'Family day',
  ],
  roadmap: [
    'Year', 'Project name', 'Leak repair date', 'Leak repairs',
    'Repair date', 'Repair goal', 'Opening date', 'Opening goal',
  ],
  questions: ['Session', 'Question', 'Invitation', 'Contact'],
}

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('## The list')[0]!
const fonts = [...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((match) => match[1])

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (value: number) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(Object.entries(facts))('slide-%s.jsx keeps its facts visible and readable on resize', async (name, required) => {
  const source = readFileSync(new URL(`./slide-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum)\b/i)
  expect(source).toMatch(/name="[^"]*[⇄?]"/)
  // Layout replaces authored coordinates with computed ones.
  for (const [tag] of source.matchAll(/<\w+[^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecoration\b/i)
  }

  const { graph, render } = createDesignEditor()
  useLocalFonts()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 1920, height: 1080 })
  const missing = new Set(required)

  function check(node: SceneNode, background: number, optional?: string) {
    if (node.name.endsWith('?')) optional = node.name
    const fill = node.fills[0]
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      const paper = fill ? luminance(fill.color) : background
      for (const child of graph.getChildren(node.id)) check(child, paper, optional)
    } else if (node.type === 'TEXT') {
      const layer = templateName(node.name)
      if (required.includes(layer)) {
        expect(optional, `${layer} must survive resize`).toBeUndefined()
        expect(node.text.trim(), layer).not.toBe('')
        missing.delete(layer)
      }
      expect(fonts, node.name).toContain(node.fontFamily)
      expect(fill?.type, node.name).toBe('SOLID')
      const ink = luminance(fill!.color)
      const contrast = (Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05)
      expect(contrast, node.name).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    }
  }

  check(root, luminance(root.fills[0]!.color))
  expect([...missing], 'Missing fact layers').toEqual([])

  if (name === 'chart-with-caption') {
    const layers = new Map(graph.flattenTree(root.id).map(({ node }) => [node.name, node]))
    let pixelsPerBike: number | undefined
    for (const label of required.filter((layer) => layer.endsWith(' count'))) {
      const count = Number(layers.get(label)!.text)
      const bar = layers.get(label.replace(' count', ' bar'))!
      expect(bar.height, label).toBeGreaterThan(0)
      pixelsPerBike ??= bar.height / count
      expect(bar.height, label).toBeCloseTo(count * pixelsPerBike)
    }
  }
})
