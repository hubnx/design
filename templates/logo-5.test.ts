import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'

// Text layers that must stay visible even on the LinkedIn company cover.
const logos = [
  { name: 'barbershop', facts: ['Shop name', 'Trade', 'Town and year'] },
  { name: 'dental-clinic', facts: ['Clinic name', 'Specialty'] },
  { name: 'brewery', facts: ['Brewery name', 'Trade', 'Town and year'] },
  { name: 'travel-agency', facts: ['Agency name', 'Service'] },
  { name: 'esports-team', facts: ['Team name', 'Division'] },
]

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const allowedFonts = new Set([...fontTable.matchAll(/^\| ([^|]+?) \|/gm)].slice(1).map(match => match[1]))

type RGB = { r: number; g: number; b: number }
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const luminance = ({ r, g, b }: RGB) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)

test.each(logos)('logo-$name uses auto layout, readable type and keeps every fact on resize', async ({ name, facts }) => {
  const source = readFileSync(new URL(`./logo-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum|dolor sit|placeholder|tbd)\b/i)
  for (const [tag] of source.matchAll(/<[A-Z][^>]*\s(?:x|y)\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecoration\b/i)
  }

  const { graph, page, render } = createDesignEditor()
  useLocalFonts()
  const roots = await render(source)
  expect(roots).toHaveLength(1)
  expect(roots[0]!.warnings ?? []).toEqual([])
  expect(graph.getNode(roots[0]!.id)).toMatchObject({ type: 'FRAME', width: 1000, height: 1000 })

  const nodes = graph.flattenTree(page.id).map(({ node }) => node)
  expect(nodes.some(node => /[⇄?]$/.test(node.name))).toBe(true)
  for (const fact of facts) {
    const layer = nodes.find(node => node.type === 'TEXT' && node.name === fact)
    expect(layer?.text.trim(), fact).toBeTruthy()
    const optional = graph.closest(layer!.id, node => node.name.endsWith('?'))
    expect(optional?.name, `${fact} must survive resize`).toBeUndefined()
  }

  for (const node of nodes) {
    if (node.type === 'FRAME') expect(node.layoutMode, node.name).not.toBe('NONE')
    if (node.type !== 'TEXT') continue
    expect(allowedFonts.has(node.fontFamily), node.fontFamily).toBe(true)
    const frame = graph.closest(node.parentId!, parent => parent.type === 'FRAME' && parent.fills.length > 0)
    const foreground = node.fills[0]!
    const background = frame!.fills[0]!
    const a = luminance(foreground.color)
    const b = luminance(background.color)
    const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    expect(contrast, node.name).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
  }
})
