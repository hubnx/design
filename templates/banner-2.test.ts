// Rule: every Banner template (part 11, 2 of 2) parses as JSX, uses auto layout and allowed OFL fonts,
// keeps real copy, uses gradient picture slots, includes reflow/optional marks, and meets contrast.
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'

const banners = [
  ['etsy-shop-banner', 1600, 400],
  ['email-header', 1200, 400],
  ['twitch-banner', 1200, 480],
  ['event-banner', 1920, 1005],
  ['sale-banner', 1600, 600],
] as const

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const allowedFonts = new Set([...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((m) => m[1]!.trim()))

// Serve self-hosted OFL fonts from public/ so the engine renders offline in Node.
beforeAll(() => {
  vi.stubGlobal('fetch', async (url: string) => {
    const file = new URL(`../public${decodeURIComponent(String(url))}`, import.meta.url)
    return new Response(readFileSync(file))
  })
})
afterAll(() => { vi.unstubAllGlobals() })

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(banners)('%s renders at %dx%d with auto layout, allowed fonts, gradient slots and readable text', async (name, width, height) => {
  const source = readFileSync(new URL(`./banner-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum|dolor\s+sit|placeholder)\b/i)
  for (const [tag] of source.matchAll(/<[A-Z][^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*decor/i)
  }

  const { graph, render } = createDesignEditor()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])

  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width, height })
  expect(root.layoutMode).not.toBe('NONE')

  let hasResizeMark = false
  let hasGradientSlot = false

  function walk(parentId: string, bgLuminance: number) {
    for (const node of graph.getChildren(parentId)) {
      if (node.name.endsWith('⇄') || node.name.endsWith('?')) hasResizeMark = true
      const fill = node.fills.find((f) => f.visible !== false)
      if (node.type === 'FRAME') {
        expect(node.layoutMode, node.name).not.toBe('NONE')
        const nextBg = fill?.type === 'SOLID' ? luminance(fill.color) : bgLuminance
        walk(node.id, nextBg)
      } else if (node.type === 'RECTANGLE' || node.type === 'ELLIPSE') {
        if (node.fills.some((f) => f.visible !== false && f.type.startsWith('GRADIENT_'))) hasGradientSlot = true
      } else if (node.type === 'TEXT') {
        expect(allowedFonts.has(node.fontFamily), `${node.name}: ${node.fontFamily}`).toBe(true)
        expect(fill?.type, node.name).toBe('SOLID')
        const ink = luminance(fill!.color)
        const ratio = (Math.max(ink, bgLuminance) + 0.05) / (Math.min(ink, bgLuminance) + 0.05)
        expect(ratio, `${node.name} (${node.fontSize}px) contrast ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
      }
    }
  }

  walk(root.id, luminance(root.fills[0]!.color))
  expect(hasResizeMark).toBe(true)
  expect(hasGradientSlot).toBe(true)
})
