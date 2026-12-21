import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor, type SceneNode } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'
import { templateName } from '../src/engine/template-source.ts'

const facts = {
  'problem-and-solution': ['Problem heading', 'Last bus', 'Shift change', 'Proposal heading', 'New departure', 'Route and fare'],
  'key-metrics': [
    'Service', 'Month', 'Trip count', 'Trip measure', 'Trip change', 'Rider count', 'Rider measure',
    'Rider change', 'Average', 'Average measure', 'Average change', 'Source',
  ],
  'case-study': ['Bakery', 'Place and period', 'Headline', 'Change', 'Result'],
  'process-steps': ['Process', 'First', 'Draw', 'Second', 'Carve', 'Third', 'Ink', 'Fourth', 'Print'],
  contact: ['Email', 'Enquiry details', 'Florist', 'City and phone'],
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
  // Rendering replaces authored coordinates with computed positions.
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
  const optional: string[] = []
  function check(node: SceneNode, background?: number, hiddenBy?: string) {
    if (node.name.endsWith('?')) {
      optional.push(node.name)
      hiddenBy = node.name
    }
    const fill = node.fills[0]
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      if (fill) {
        expect(fill.type, node.name).toBe('SOLID')
        background = luminance(fill.color)
      }
      for (const child of graph.getChildren(node.id)) check(child, background, hiddenBy)
    } else if (node.type === 'TEXT') {
      const layer = templateName(node.name)
      if (required.includes(layer)) {
        expect(hiddenBy, `${layer} must survive resize`).toBeUndefined()
        expect(node.text.trim(), layer).not.toBe('')
        missing.delete(layer)
      }
      expect(fonts, node.name).toContain(node.fontFamily)
      expect(fill?.type, node.name).toBe('SOLID')
      const ink = luminance(fill!.color)
      const ratio = (Math.max(ink, background!) + 0.05) / (Math.min(ink, background!) + 0.05)
      expect(ratio, node.name).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    } else if (node.name.endsWith('photo?')) {
      expect(fill?.type, node.name).toMatch(/^GRADIENT_/)
    }
  }

  check(root)
  expect([...missing], 'Missing facts').toEqual([])
  // Gate 0 hides the last optional layer first.
  if (name === 'case-study') expect(optional[0]).toBe('Bread counter photo?')
})
