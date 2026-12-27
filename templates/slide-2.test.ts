// Rule: Slide templates (part 14, 2 of 2) parse as 1920x1080 Design JSX with auto layout,
// allowed OFL fonts from docs/templates.md, resize marks, gradient picture slots, real copy and AA contrast.
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'

const slides = [
  ['timeline', false, []],
  ['team', true, ['Maya Lin-Patel', 'David Osei', 'Clara Novak']],
  ['comparison', false, []],
  ['picture-and-caption', true, ['Michael D Beckwith']],
  ['thank-you', true, []],
] as const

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

// Serve self-hosted OFL fonts from public/ so createDesignEditor().render() runs offline in Vitest.
beforeAll(() => {
  vi.stubGlobal('fetch', async (url: string | URL) => {
    const path = typeof url === 'string' ? url : url.pathname
    return new Response(readFileSync(new URL(`../public${decodeURIComponent(path)}`, import.meta.url)))
  })
})
afterAll(() => { vi.unstubAllGlobals() })

test.each(slides)('slide-%s.jsx keeps required text and passes design checks', async (name, expectsPhoto, requiredText) => {
  const source = readFileSync(new URL(`./slide-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum|dolor\s+sit|placeholder|tbd)\b/i)
  for (const [tag] of source.matchAll(/<[A-Z][^>]*\s(?:x|y)\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecor(?:ation)?\b/i)
  }

  const { graph, render } = createDesignEditor()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])

  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 1920, height: 1080 })

  let hasResizeMark = false
  let hasGradientSlot = false
  const missingText = new Set<string>(requiredText)

  function check(id: string, bg: RGB | null) {
    const node = graph.getNode(id)!
    if (node.name.endsWith('⇄') || node.name.endsWith('?')) hasResizeMark = true
    if (id !== root.id && !/\bdecor(?:ation)?\b/i.test(node.name)) {
      expect(node.layoutPositioning, node.name).not.toBe('ABSOLUTE')
    }

    const fills = (node.fills ?? []).filter((f) => f.visible !== false)
    const topSolid = [...fills].reverse().find((f) => f.type === 'SOLID')
    const effectiveBg =
      node.type === 'FRAME' && topSolid
        ? bg && (topSolid.opacity ?? 1) < 1
          ? blend(topSolid.color, bg, topSolid.opacity ?? 1)
          : topSolid.color
        : bg

    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
    } else if (node.type === 'TEXT') {
      for (const text of requiredText) {
        if (!node.text.includes(text)) continue
        missingText.delete(text)
        const optional = graph.closest(node.id, (layer) => layer.name.endsWith('?'))
        expect(optional?.name, `${text} must survive resize`).toBeUndefined()
      }
      expect(allowedFonts.has(node.fontFamily), `${node.name}: ${node.fontFamily}`).toBe(true)
      expect(topSolid, `${node.name} fill`).toBeDefined()
      expect(effectiveBg, `${node.name} bg`).not.toBeNull()
      const fg = blend(topSolid!.color, effectiveBg!, (topSolid!.opacity ?? 1) * (node.opacity ?? 1))
      const ratio = contrast(fg, effectiveBg!)
      expect(ratio, `${node.name} (${node.fontSize}px): ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    } else if ((node.type === 'RECTANGLE' || node.type === 'ELLIPSE') && /\b(photo|picture|portrait)\b/i.test(node.name)) {
      expect(fills.some((f) => f.type.startsWith('GRADIENT_')), `${node.name} gradient`).toBe(true)
      if (name === 'team' && node.name.includes('portrait')) {
        expect(node.minHeight ?? 0, node.name).toBeGreaterThanOrEqual(40)
      }
      hasGradientSlot = true
    }

    for (const childId of node.childIds) check(childId, effectiveBg)
  }

  check(root.id, null)
  expect([...missingText], 'Missing required text').toEqual([])
  expect(hasResizeMark).toBe(true)
  if (expectsPhoto) expect(hasGradientSlot).toBe(true)
})
