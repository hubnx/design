// Rule: Logo templates (part 13, 1 of 2) parse as 1000×1000 Design JSX with auto layout,
// allowed OFL fonts from docs/templates.md, resize marks, real copy, no stock images and AA contrast.
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'

const logos = [
  { name: 'monogram', requiredText: 'PORTLAND' },
  { name: 'wordmark', requiredText: 'BRISTOL' },
  { name: 'badge', requiredText: 'CASCADE RANGE' },
  { name: 'bakery', requiredText: 'MONTPELIER · VERMONT' },
  { name: 'coffee-shop', requiredText: 'SEATTLE' },
]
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
const blend = (fg: RGB, bg: RGB, alpha: number): RGB => ({
  r: fg.r * alpha + bg.r * (1 - alpha),
  g: fg.g * alpha + bg.g * (1 - alpha),
  b: fg.b * alpha + bg.b * (1 - alpha),
})
const contrast = (a: RGB, b: RGB) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// Serve self-hosted OFL fonts from disk so createDesignEditor().render() runs offline in Vitest.
beforeAll(() => {
  vi.stubGlobal('fetch', async (url: string | URL) => {
    const path = typeof url === 'string' ? url : url.pathname
    return new Response(readFileSync(new URL(`../public${decodeURIComponent(path)}`, import.meta.url)))
  })
})
afterAll(() => { vi.unstubAllGlobals() })

test('the monogram crest fits wide initials and keeps its two-letter size', async () => {
  const source = readFileSync(new URL('./logo-monogram.jsx', import.meta.url), 'utf8')
  const { graph, render } = createDesignEditor()
  for (const initials of ['AV', 'WMW']) {
    const [root] = await render(source.replace('>AV<', `>${initials}<`))
    const { node } = graph.flattenTree(root!.id).find(({ node }) => node.text === initials)!
    const crest = graph.getNode(node.parentId!)!
    expect(node.x).toBeGreaterThanOrEqual(0)
    expect(node.x + node.width).toBeLessThanOrEqual(crest.width)
    if (initials === 'AV') expect(crest.width).toBe(220)
  }
})

test.each(logos)('logo-$name keeps required text and passes design checks', async ({ name, requiredText }) => {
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
  let foundRequiredText = false

  function check(id: string, bg: RGB | null) {
    const node = graph.getNode(id)!
    if (node.name.endsWith('⇄') || node.name.endsWith('?')) hasResizeMark = true
    if (id !== root.id && !/\bdecor(?:ation)?\b/i.test(node.name)) {
      expect(node.layoutPositioning, node.name).not.toBe('ABSOLUTE')
    }

    const fills = (node.fills ?? []).filter((f) => f.visible !== false)
    expect(fills.some((f) => f.type === 'IMAGE'), `${node.name} stock image`).toBe(false)
    const topSolid = [...fills].reverse().find((f) => f.type === 'SOLID')
    const effectiveBg =
      node.type === 'FRAME' && topSolid
        ? bg && (topSolid.opacity ?? 1) < 1
          ? blend(topSolid.color, bg, topSolid.opacity ?? 1)
          : topSolid.color
        : bg

    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
    } else if (/\b(photo|picture|portrait)\b/i.test(node.name)) {
      expect(fills.some((f) => f.type.startsWith('GRADIENT_')), `${node.name} gradient`).toBe(true)
    } else if (node.type === 'TEXT') {
      if (node.text.includes(requiredText)) {
        foundRequiredText = true
        const optional = graph.closest(node.id, (layer) => layer.name.endsWith('?'))
        expect(optional?.name, `${requiredText} must survive resize`).toBeUndefined()
      }
      expect(allowedFonts.has(node.fontFamily), `${node.name}: ${node.fontFamily}`).toBe(true)
      expect(topSolid, `${node.name} fill`).toBeDefined()
      expect(effectiveBg, `${node.name} bg`).not.toBeNull()
      const fg = blend(topSolid!.color, effectiveBg!, (topSolid!.opacity ?? 1) * (node.opacity ?? 1))
      const ratio = contrast(fg, effectiveBg!)
      const min = node.fontSize >= 24 ? 3 : 4.5
      expect(ratio, `${node.name} (${node.fontSize}px): ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(min)
    }

    for (const childId of node.childIds) check(childId, effectiveBg)
  }

  check(root.id, null)
  expect(foundRequiredText, `Missing ${requiredText}`).toBe(true)
  expect(hasResizeMark).toBe(true)
})
