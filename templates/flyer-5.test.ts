import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor, type SceneNode } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'
import { templateName } from '../src/engine/template-source.ts'

const facts = {
  'tax-preparation': ['Firm', 'Service', 'Federal filing', 'Federal fee', 'State filing', 'State fee', 'Booking', 'Office hours', 'Address'],
  babysitting: ['Greeting', 'Service', 'Rate and ages', 'Hours', 'Area', 'Booking'],
  'art-class': ['Class', 'Title', 'Teacher', 'Session', 'Venue', 'Price', 'Booking'],
  'food-drive': ['Host', 'Event', 'Request', 'Groceries', 'When', 'Where'],
  'guitar-lessons': ['Teacher', 'Service', 'Rate', 'Schedule', 'Location', 'Action', 'Phone'],
}

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const fonts = [...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((match) => match[1])

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (value: number) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(Object.entries(facts))('%s flyer renders with readable text and keeps every fact on resize', async (name, required) => {
  const source = readFileSync(new URL(`./flyer-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum)\b/i)
  // Auto layout replaces authored positions with computed ones.
  for (const [tag] of source.matchAll(/<\w+[^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecoration\b/i)
  }

  const { graph, render } = createDesignEditor()
  useLocalFonts()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 816, height: 1056 })

  const found = new Set<string>()
  function check(node: SceneNode, background?: number, optionalAncestor?: string) {
    const optional = node.name.endsWith('?') ? node.name : optionalAncestor
    const fill = node.fills[0]
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      if (fill) {
        expect(fill.type, node.name).toBe('SOLID')
        background = luminance(fill.color)
      }
      for (const child of graph.getChildren(node.id)) check(child, background, optional)
    } else if (node.type === 'TEXT') {
      const label = templateName(node.name)
      if (required.includes(label)) {
        expect(optional, `${label} must stay visible`).toBeUndefined()
        found.add(label)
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
  expect(found).toEqual(new Set(required))
})
