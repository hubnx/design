import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'

const facts = {
  'comedy-show': ['Show', 'Headliner', 'Showtime', 'Club', 'Address', 'Price', 'Entry'],
  'workshop-series': [
    'Series', 'Hours', 'First date', 'Design', 'Second date', 'Carving', 'Third date', 'Printing',
    'Studio', 'Fee', 'Registration',
  ],
  'book-fair': ['Library', 'Event', 'Hours', 'Location', 'Admission'],
  'health-fair': ['Event', 'Entry', 'Hours', 'Venue', 'Address'],
  'trivia-night': ['Event', 'Start time', 'Location', 'Cost', 'Sign up'],
}

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const allowedFonts = new Set([...fontTable.matchAll(/^\| ([^|]+) \|/gm)].map(match => match[1]).filter(name => name !== 'Family'))

type RGB = { r: number; g: number; b: number }
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const luminance = ({ r, g, b }: RGB) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
const blend = (fg: RGB, bg: RGB, alpha: number): RGB => ({
  r: fg.r * alpha + bg.r * (1 - alpha),
  g: fg.g * alpha + bg.g * (1 - alpha),
  b: fg.b * alpha + bg.b * (1 - alpha),
})

function contrast(a: RGB, b: RGB) {
  const first = luminance(a)
  const second = luminance(b)
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

test.each(Object.entries(facts))('poster-%s.jsx follows template rules and keeps every fact', async (name, required) => {
  const source = readFileSync(new URL(`./poster-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum|placeholder|tbd)\b/i)
  // The rendered graph can't distinguish x={0} from a default position.
  for (const [tag] of source.matchAll(/<[A-Z][^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/\bname=["'][^"']*\bdecoration\b/i)
  }

  const { graph, render } = createDesignEditor()
  useLocalFonts()
  const roots = await render(source)
  expect(roots).toHaveLength(1)
  expect(roots[0]!.warnings ?? []).toEqual([])
  const root = graph.getNode(roots[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 1056, height: 1632 })

  const kept = new Set<string>()
  let hasResizeMark = false
  function visit(id: string, background?: RGB, optional = false) {
    const node = graph.getNode(id)!
    optional ||= node.name.endsWith('?')
    hasResizeMark ||= optional || node.name.endsWith('⇄')
    const fill = node.fills.find(fill => fill.visible && fill.type === 'SOLID')
    const color = fill && background ? blend(fill.color, background, fill.opacity * node.opacity) : fill?.color
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      background = color ?? background
    } else if (node.type === 'TEXT') {
      if (!optional) kept.add(node.name)
      expect(allowedFonts, node.name).toContain(node.fontFamily)
      expect(color, node.name).toBeDefined()
      expect(background, node.name).toBeDefined()
      expect(contrast(color!, background!), node.name).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    } else if (/photo/i.test(node.name)) {
      expect(node.fills.some(fill => fill.visible && fill.type.startsWith('GRADIENT_')), node.name).toBe(true)
    }
    for (const child of node.childIds) visit(child, background, optional)
  }

  visit(root.id)
  expect(hasResizeMark).toBe(true)
  for (const fact of required) expect(kept, `${fact} missing or optional`).toContain(fact)
})
