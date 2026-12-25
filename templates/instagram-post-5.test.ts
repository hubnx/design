// Rule: Instagram post templates (part 7, set 5) parse as 1080x1080 Design JSX with auto layout,
// allowed OFL fonts, gradient picture slots, real copy, AA contrast and non-droppable fact layers.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor, REFLOW_FLIP_KEY } from '../src/engine/index.ts'
import { layOutTemplate, resizeTemplate } from '../src/engine/lay-out-template.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'

// Layer names holding facts a reader acts on (never `?` and never inside a `?` ancestor).
export const FACT_LAYERS: Record<string, readonly string[]> = {
  'instagram-post-new-arrival.jsx': ['Shop name', 'Product name', 'Price', 'Launch date', 'Store address', 'Store website'],
  'instagram-post-behind-the-scenes.jsx': ['Studio name', 'Headline', 'Visit info', 'Studio address'],
  'instagram-post-holiday-greeting.jsx': ['Headline', 'Shop name', 'Hours text', 'Online note'],
  'instagram-post-milestone-thank-you.jsx': ['Milestone number', 'Milestone label', 'Workshop name', 'Event invite', 'Workshop address'],
  'instagram-post-questions-and-answers.jsx': ['Session title', 'Host name', 'Session time', 'Reply instructions'],
}

const templateSource = (file: string) => readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const allowedFonts = new Set(
  [...fontTable.matchAll(/^\|\s*([^|]+?)\s*\|/gm)].map((m) => m[1]!.trim()).filter((n) => n && n !== 'Family' && !/^-+$/.test(n)),
)

type RGB = { r: number; g: number; b: number }
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const luminance = ({ r, g, b }: RGB) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
const blend = (fg: RGB, bg: RGB, a: number): RGB => ({ r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a) })
const contrast = (a: RGB, b: RGB) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

async function checkTemplate(source: string, factNames: readonly string[]) {
  expect(source).not.toMatch(/\b(lorem|ipsum|dolor\s+sit|placeholder|tbd)\b/i)
  for (const [tag] of source.matchAll(/<[A-Z][^>]*\s(?:x|y)\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecor(?:ation)?\b/i)
  }

  const { render } = createDesignEditor()
  useLocalFonts()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])

  const { graph, root, optional } = await layOutTemplate(source)
  expect(root).toMatchObject({ type: 'FRAME', width: 1080, height: 1080 })

  let hasResizeMark = optional.size > 0
  const seenFacts = new Set<string>()
  const factSet = new Set(factNames)

  function walk(id: string, bg: RGB | null) {
    const node = graph.getNode(id)!
    if (node.pluginData.some(({ key }) => key === REFLOW_FLIP_KEY)) hasResizeMark = true
    if (id !== root.id && !/\bdecor(?:ation)?\b/i.test(node.name)) {
      expect(node.layoutPositioning, node.name).not.toBe('ABSOLUTE')
    }
    if (factSet.has(node.name)) {
      seenFacts.add(node.name)
      expect(optional.has(node.id), `Fact layer "${node.name}" or an ancestor is optional`).toBe(false)
    }

    const fills = (node.fills ?? []).filter((f) => f.visible !== false)
    const solid = [...fills].reverse().find((f) => f.type === 'SOLID')
    const nextBg = node.type === 'FRAME' && solid
      ? (bg && (solid.opacity ?? 1) < 1 ? blend(solid.color, bg, solid.opacity ?? 1) : solid.color)
      : bg

    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
    } else if (node.type === 'TEXT') {
      expect(allowedFonts.has(node.fontFamily), `${node.name}: ${node.fontFamily}`).toBe(true)
      expect(solid, `${node.name} solid fill`).toBeDefined()
      expect(nextBg, `${node.name} frame bg`).not.toBeNull()
      const fg = blend(solid!.color, nextBg!, (solid!.opacity ?? 1) * (node.opacity ?? 1))
      expect(contrast(fg, nextBg!), `${node.name} (${node.fontSize}px)`).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    } else if (/\b(photo|picture)\b/i.test(node.name)) {
      expect(fills.some((f) => f.type.startsWith('GRADIENT_')), `${node.name} gradient`).toBe(true)
    }

    for (const childId of node.childIds) walk(childId, nextBg)
  }

  walk(root.id, null)
  expect([...seenFacts].sort()).toEqual([...factSet].sort())
  expect(hasResizeMark).toBe(true)
}

test.each(Object.entries(FACT_LAYERS))('%s passes JSX, layout, font, contrast and fact-preservation checks', async (file, factNames) => {
  await checkTemplate(templateSource(file), factNames)
})

test('holiday greeting keeps voucher availability when tight space drops optional layers', async () => {
  const { layers, hidden } = await resizeTemplate(templateSource('instagram-post-holiday-greeting.jsx'), { width: 1200, height: 80 })
  const vouchers = [...layers.values()].find((node) => node.type === 'TEXT' && node.text.includes('Gift vouchers available online all holiday'))!
  expect(vouchers.visible).toBe(true)
  expect(hidden).toContain('Festive accent?')
  expect(hidden).toContain('Greeting note?')
})

test('the fact check rejects an optional ancestor even when the flip mark comes last', async () => {
  const source = templateSource('instagram-post-holiday-greeting.jsx').replace('name="Details"', 'name="Details? ⇄"')
  await expect(checkTemplate(source, ['Hours text'])).rejects.toThrow(/Hours text/)
})
