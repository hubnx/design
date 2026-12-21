// Rules in docs/templates.md, including the facts that must survive every resize.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'
import { templateName } from '../src/engine/template-source.ts'

const facts = {
  'theatre-play': ['Play', 'Playwright', 'Performance', 'Theatre', 'Tickets'],
  'job-fair': ['District', 'Event', 'Openings', 'Date', 'Hours', 'Place', 'Entry'],
  'charity-run': ['Course', 'Race name', 'Beneficiary', 'Start time', 'Start line', 'Fee', 'Sign up'],
  'museum-exhibit': ['Museum', 'Exhibit', 'Subject', 'Dates', 'Hours', 'Address', 'Admission'],
  'recycling-guide': ['Title', 'Preparation', 'Include', 'Materials', 'Exclude', 'Exceptions', 'Pickup', 'Set out'],
}

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const allowedFonts = new Set([...fontTable.matchAll(/^\| ([^|]+) \|/gm)].slice(1).map((row) => row[1]))

type RGB = { r: number; g: number; b: number }
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const luminance = ({ r, g, b }: RGB) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
function contrast(a: RGB, b: RGB) {
  const first = luminance(a)
  const second = luminance(b)
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

test.each(Object.entries(facts))('poster-%s.jsx follows design rules and keeps its facts', async (name, required) => {
  const source = readFileSync(new URL(`./poster-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum|dolor sit|placeholder|tbd)\b/i)
  // Rendering loses explicit zero coordinates on the root.
  for (const [tag] of source.matchAll(/<[A-Z][^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecoration\b/i)
  }

  const { graph, render } = createDesignEditor()
  useLocalFonts()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 1056, height: 1632 })

  const missing = new Set(required)
  let hasResizeMark = false
  let hasPicture = false

  function check(id: string, background?: RGB, optionalLayer?: string) {
    const node = graph.getNode(id)!
    if (node.name.endsWith('?')) optionalLayer = node.name
    if (optionalLayer || node.name.endsWith('⇄')) hasResizeMark = true
    const fill = node.fills.find((paint) => paint.visible)
    if (node.type === 'FRAME' || node.type === 'TEXT') {
      // These posters use opaque solids wherever text is drawn.
      expect(node.opacity, node.name).toBe(1)
      if (fill) expect(fill, node.name).toMatchObject({ type: 'SOLID', opacity: 1 })
    }
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      background = fill?.color ?? background
    } else if (node.type === 'TEXT') {
      expect(allowedFonts.has(node.fontFamily), node.fontFamily).toBe(true)
      expect(node.text.trim(), node.name).not.toBe('')
      expect(fill, node.name).toBeDefined()
      expect(background, node.name).toBeDefined()
      const ratio = contrast(fill!.color, background!)
      expect(ratio, node.name).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
      const label = templateName(node.name)
      if (required.includes(label)) {
        expect(optionalLayer, `${label} must survive resize`).toBeUndefined()
        missing.delete(label)
      }
    } else if (/\bphoto\b/i.test(node.name)) {
      expect(fill?.type, node.name).toMatch(/^GRADIENT_/)
      hasPicture = true
    }
    for (const child of node.childIds) check(child, background, optionalLayer)
  }

  check(root.id)
  expect([...missing], 'Missing fact layers').toEqual([])
  expect(hasResizeMark).toBe(true)
  expect(hasPicture).toBe(true)
})
