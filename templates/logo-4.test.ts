// Rule: Logo templates (part 13, set 4) parse as 1000×1000 Design JSX with auto layout,
// allowed OFL fonts from docs/templates.md, resize marks, real copy, AA contrast, and facts kept on resize.
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'

export const logoSet4Facts = {
  'hair-salon': ['Brand name', 'Specialty', 'Location', 'Phone'],
  plumbing: ['Brand name', 'Trade', 'Service area', 'Dispatch phone'],
  'yoga-studio': ['Brand name', 'Category', 'Location'],
  'pet-grooming': ['Brand name', 'Specialty', 'Location and hours'],
  'clothing-brand': ['Brand name', 'Category', 'Origin', 'Established'],
} as const

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const allowedFonts = new Set(
  [...fontTable.matchAll(/^\|\s*([^|]+?)\s*\|/gm)]
    .map((m) => m[1]!.trim())
    .filter((name) => name && name !== 'Family' && !/^-+$/.test(name)),
)

type RGB = { r: number; g: number; b: number }
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const luminance = ({ r, g, b }: RGB) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
const blend = (fg: RGB, bg: RGB, a: number): RGB => ({ r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a) })
const contrast = (a: RGB, b: RGB) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }

// Serve self-hosted OFL fonts from public/ so createDesignEditor().render() runs offline in Vitest.
beforeAll(() => {
  vi.stubGlobal('fetch', async (url: string | URL) => {
    const path = typeof url === 'string' ? url : url.pathname
    return new Response(readFileSync(new URL(`../public${decodeURIComponent(path)}`, import.meta.url)))
  })
})
afterAll(() => { vi.unstubAllGlobals() })

test.each(Object.entries(logoSet4Facts))('logo-%s passes design and fact-survival checks', async (name, factLayers) => {
  const source = readFileSync(new URL(`./logo-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum|dolor\s+sit|placeholder|tbd)\b/i)
  for (const [tag] of source.matchAll(/<[A-Z][^>]*\s(?:x|y)\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecor(?:ation)?\b/i)
  }

  const { graph, render } = createDesignEditor()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])

  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 1000, height: 1000 })

  let hasResizeMark = false
  const foundFacts = new Set<string>()
  const requiredFacts = new Set<string>(factLayers)

  function check(id: string, bg: RGB | null) {
    const node = graph.getNode(id)!
    if (node.name.endsWith('⇄') || node.name.endsWith('?')) hasResizeMark = true
    if (id !== root.id && !/\bdecor(?:ation)?\b/i.test(node.name)) {
      expect(node.layoutPositioning, node.name).not.toBe('ABSOLUTE')
    }
    const baseName = node.name.replace(/\s*\?$/, '')
    if (requiredFacts.has(baseName)) {
      foundFacts.add(baseName)
      const optional = graph.closest(node.id, (layer) => layer.name.endsWith('?'))
      expect(optional?.name, `${node.name} must survive resize`).toBeUndefined()
    }

    const fills = (node.fills ?? []).filter((f) => f.visible !== false)
    expect(fills.some((f) => f.type === 'IMAGE'), `${node.name} stock image`).toBe(false)
    const topSolid = [...fills].reverse().find((f) => f.type === 'SOLID')
    const effectiveBg =
      node.type === 'FRAME' && topSolid
        ? bg && (topSolid.opacity ?? 1) < 1 ? blend(topSolid.color, bg, topSolid.opacity ?? 1) : topSolid.color
        : bg

    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
    } else if (/\b(photo|picture|portrait)\b/i.test(node.name)) {
      expect(fills.some((f) => f.type.startsWith('GRADIENT_')), `${node.name} gradient`).toBe(true)
    } else if (node.type === 'TEXT') {
      expect(allowedFonts.has(node.fontFamily), `${node.name}: ${node.fontFamily}`).toBe(true)
      expect(topSolid, `${node.name} fill`).toBeDefined()
      expect(effectiveBg, `${node.name} bg`).not.toBeNull()
      const fg = blend(topSolid!.color, effectiveBg!, (topSolid!.opacity ?? 1) * (node.opacity ?? 1))
      const ratio = contrast(fg, effectiveBg!)
      expect(ratio, `${node.name} (${node.fontSize}px): ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    }
    for (const childId of node.childIds) check(childId, effectiveBg)
  }

  check(root.id, null)
  expect([...requiredFacts].filter((layer) => !foundFacts.has(layer)), 'Missing fact layers').toEqual([])
  expect(hasResizeMark).toBe(true)
})
