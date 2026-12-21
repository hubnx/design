// Rule: Invitation templates (part 12, set 3) parse as 480x672 auto-layout Design JSX using allowed OFL
// fonts, gradient picture slots, real copy, AA contrast, and never drop layers holding actionable facts.
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'

// Actionable facts per template: kept easy to lift into a shared check across all templates.
export const INVITATION_SET_3_FACTS = {
  'engagement-party': ['Event', 'Couple names', 'Date', 'Time', 'Venue', 'Address', 'RSVP'],
  'anniversary': ['Milestone year', 'Couple names', 'Date', 'Time', 'Venue', 'Address', 'RSVP'],
  'game-night': ['Title', 'Hosts', 'Date', 'Time', 'Address', 'City', 'RSVP'],
  'farewell-party': ['Honoree', 'Event', 'Date', 'Time', 'Venue', 'Address', 'RSVP'],
  'company-event': ['Company', 'Event type', 'Title', 'Date', 'Time', 'Venue', 'Address', 'Price', 'Register'],
} as const satisfies Record<string, readonly string[]>

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const allowedFonts = new Set(
  [...fontTable.matchAll(/^\|\s*([^|]+?)\s*\|/gm)].map((m) => m[1]!.trim()).filter((n) => n && n !== 'Family' && !/^-+$/.test(n)),
)

type RGB = { r: number; g: number; b: number }
const lum = ({ r, g, b }: RGB) => {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}
const blend = (fg: RGB, bg: RGB, a: number): RGB => ({
  r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a),
})
const contrast = (a: RGB, b: RGB) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)

beforeAll(() => {
  vi.stubGlobal('fetch', async (url: string | URL) => {
    const path = typeof url === 'string' ? url : url.pathname
    return new Response(readFileSync(new URL(`../public${decodeURIComponent(path)}`, import.meta.url)))
  })
})
afterAll(() => { vi.unstubAllGlobals() })

test.each(Object.entries(INVITATION_SET_3_FACTS))(
  'invitation-%s.jsx passes JSX, layout, font, copy, contrast and non-dropping facts checks',
  async (name, factLayers) => {
    const source = readFileSync(new URL(`./invitation-${name}.jsx`, import.meta.url), 'utf8')
    expect(source).not.toMatch(/\b(lorem|ipsum|dolor\s+sit|placeholder|tbd)\b/i)
    for (const [tag] of source.matchAll(/<[A-Z][^>]*\s(?:x|y)\s*=[^>]*>/g)) {
      expect(tag).toMatch(/name=["'][^"']*\bdecor(?:ation)?\b/i)
    }

    const { graph, render } = createDesignEditor()
    const results = await render(source)
    expect(results).toHaveLength(1)
    expect(results[0]!.warnings ?? []).toEqual([])
    const root = graph.getNode(results[0]!.id)!
    expect(root).toMatchObject({ type: 'FRAME', width: 480, height: 672 })

    let hasResizeMark = false
    let hasGradientSlot = false
    const optional: string[] = []
    const foundFacts = new Map<string, string>()

    function check(id: string, bg: RGB | null) {
      const node = graph.getNode(id)!
      if (node.name.endsWith('⇄') || node.name.endsWith('?')) hasResizeMark = true
      if (node.name.endsWith('?')) optional.push(node.name)
      if (id !== root.id && !/\bdecor(?:ation)?\b/i.test(node.name)) expect(node.layoutPositioning, node.name).not.toBe('ABSOLUTE')
      if ((factLayers as readonly string[]).includes(node.name)) foundFacts.set(node.name, node.id)

      const fills = (node.fills ?? []).filter((fill) => fill.visible !== false)
      const solid = [...fills].reverse().find((fill) => fill.type === 'SOLID')
      const effectiveBg = node.type === 'FRAME' && solid
        ? (bg && (solid.opacity ?? 1) < 1 ? blend(solid.color, bg, solid.opacity ?? 1) : solid.color)
        : bg

      if (node.type === 'FRAME') {
        expect(node.layoutMode, node.name).not.toBe('NONE')
      } else if (/\b(photo|picture|portrait)\b/i.test(node.name)) {
        expect(fills.some((fill) => fill.type.startsWith('GRADIENT_')), `${node.name} gradient`).toBe(true)
        hasGradientSlot = true
      } else if (node.type === 'TEXT') {
        expect(allowedFonts.has(node.fontFamily), `${node.name}: ${node.fontFamily}`).toBe(true)
        expect(solid, `${node.name} fill`).toBeDefined()
        expect(effectiveBg, `${node.name} bg`).not.toBeNull()
        const fg = blend(solid!.color, effectiveBg!, (solid!.opacity ?? 1) * (node.opacity ?? 1))
        const ratio = contrast(fg, effectiveBg!)
        expect(ratio, `${node.name} (${node.fontSize}px): ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
      }
      for (const childId of node.childIds) check(childId, effectiveBg)
    }

    check(root.id, null)
    expect(hasResizeMark).toBe(true)
    expect(hasGradientSlot).toBe(true)
    expect(optional[0]).toMatch(/photo\?$/)
    for (const fact of factLayers) {
      const id = foundFacts.get(fact)
      expect(id, `Missing fact layer: ${fact}`).toBeDefined()
      expect(graph.closest(id!, (layer) => layer.name.endsWith('?'))?.name, `Fact "${fact}" must survive resize`).toBeUndefined()
    }
  },
)
