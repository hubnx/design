// Rule: Invitation templates (part 12, set 3) parse as 480x672 auto-layout Design JSX using allowed OFL
// fonts, gradient picture slots, real copy, AA contrast, and never drop layers holding actionable facts.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor, REFLOW_FLIP_KEY, REFLOW_OPTIONAL_KEY } from '../src/engine/index.ts'
import { layOutTemplate, resizeTemplate } from '../src/engine/lay-out-template.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'

// Actionable facts per template: kept easy to lift into a shared check across all templates.
export const INVITATION_SET_3_FACTS = {
  'engagement-party': ['Event', 'Couple names', 'Date', 'Time', 'Venue', 'Address', 'RSVP'],
  'anniversary': ['Milestone year', 'Couple names', 'Date', 'Time', 'Venue', 'Address', 'RSVP'],
  'game-night': ['Title', 'Hosts', 'Date', 'Time', 'Address', 'City', 'RSVP', 'Bring note'],
  'farewell-party': ['Honoree', 'Event', 'Date', 'Time', 'Venue', 'Address', 'RSVP'],
  'company-event': ['Company', 'Event type', 'Title', 'Date', 'Time', 'Venue', 'Address', 'Price', 'Register'],
} as const satisfies Record<string, readonly string[]>

const templateSource = (name: string) => readFileSync(new URL(`./invitation-${name}.jsx`, import.meta.url), 'utf8')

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

test.each(Object.entries(INVITATION_SET_3_FACTS))(
  'invitation-%s.jsx passes JSX, layout, font, copy, contrast and non-dropping facts checks',
  async (name, factLayers) => {
    const source = templateSource(name)
    expect(source).not.toMatch(/\b(lorem|ipsum|dolor\s+sit|placeholder|tbd)\b/i)
    for (const [tag] of source.matchAll(/<[A-Z][^>]*\s(?:x|y)\s*=[^>]*>/g)) {
      expect(tag).toMatch(/name=["'][^"']*\bdecor(?:ation)?\b/i)
    }

    const { render } = createDesignEditor()
    useLocalFonts()
    const results = await render(source)
    expect(results).toHaveLength(1)
    expect(results[0]!.warnings ?? []).toEqual([])

    const { graph, root, optional, spills } = await layOutTemplate(source)
    expect(root).toMatchObject({ type: 'FRAME', width: 480, height: 672 })
    expect(spills).toEqual([])

    let hasResizeMark = optional.size > 0
    let hasGradientSlot = false
    const optionalInOrder: string[] = []
    const foundFacts = new Map<string, string>()

    function check(id: string, bg: RGB | null) {
      const node = graph.getNode(id)!
      if (node.pluginData.some(({ key }) => key === REFLOW_FLIP_KEY)) hasResizeMark = true
      if (node.pluginData.some(({ key }) => key === REFLOW_OPTIONAL_KEY)) optionalInOrder.push(node.name)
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
    expect(optionalInOrder[0]).toMatch(/photo$/)
    for (const fact of factLayers) {
      const id = foundFacts.get(fact)
      expect(id, `Missing fact layer: ${fact}`).toBeDefined()
      expect(optional.has(id!), `Fact "${fact}" must survive resize`).toBe(false)
    }
  },
)

function isShown(graph: Awaited<ReturnType<typeof resizeTemplate>>['graph'], id: string) {
  for (let node = graph.getNode(id); node; node = node.parentId ? graph.getNode(node.parentId) : undefined) {
    if (!node.visible) return false
  }
  return true
}

test('game night keeps BYO game visible on LinkedIn company cover while optional layers drop first', async () => {
  const { graph, layers, hidden, spills } = await resizeTemplate(templateSource('game-night'), 'linkedin.company-cover')
  expect(spills).toEqual([])
  const bringNote = [...layers.values()].find((node) => node.type === 'TEXT' && /BYO game/i.test(node.text))
  expect(bringNote).toBeDefined()
  expect(isShown(graph, bringNote!.id)).toBe(true)
  expect(hidden.some((name) => /bring note/i.test(name))).toBe(false)
  expect(hidden).toContain('Tagline?')
})
