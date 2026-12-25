// Rule: every Banner template (part 11, set 5) parses as JSX at its target size, uses auto layout and allowed
// OFL fonts from docs/templates.md, keeps real copy, uses gradient picture slots, meets AA contrast, and never
// marks a fact layer (or any ancestor of one) as optional with `?`.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { createDesignEditor, REFLOW_FLIP_KEY, type SceneNode } from '../src/engine/index.ts'
import { layOutTemplate, resizeTemplate } from '../src/engine/lay-out-template.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const rules = readFileSync(join(root, 'docs', 'templates.md'), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const allowedFonts = new Set([...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((m) => m[1]!.trim()))

// Actionable facts per template: never carry `?` and never sit under an ancestor ending in `?`.
export const banner5Facts: Readonly<Record<string, readonly string[]>> = {
  'banner-community-forum-banner.jsx': ['Forum name', 'Next meetup', 'Join info'],
  'banner-app-feature-graphic.jsx': ['App name', 'Value prop', 'Price', 'Platforms'],
  'banner-conference-backdrop.jsx': ['Dates and venue', 'Event name', 'Admission', 'Registration'],
  'banner-shop-window-banner.jsx': ['Shop name', 'Offer', 'Hours and address'],
  'banner-membership-page-banner.jsx': ['Club name', 'Plan kicker', 'Price', 'Terms', 'Join CTA'],
}

const banners = [
  { file: 'banner-community-forum-banner.jsx', width: 1600, height: 400 },
  { file: 'banner-app-feature-graphic.jsx', width: 1024, height: 500 },
  { file: 'banner-conference-backdrop.jsx', width: 1920, height: 1080 },
  { file: 'banner-shop-window-banner.jsx', width: 1800, height: 600 },
  { file: 'banner-membership-page-banner.jsx', width: 1600, height: 500 },
] as const

type RGB = { r: number; g: number; b: number }
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const lum = ({ r, g, b }: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
const contrast = (a: RGB, b: RGB) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)

const templateSource = (file: string) => readFileSync(join(root, 'templates', file), 'utf8')

async function checkBanner(source: string, { file, width, height }: typeof banners[number]) {
  const facts = new Set(banner5Facts[file]!)
  const { render } = createDesignEditor()
  useLocalFonts()
  const rendered = await render(source)
  expect(rendered).toHaveLength(1)
  expect(rendered[0]!.warnings ?? []).toEqual([])

  const { graph, root: frame, optional, spills } = await layOutTemplate(source)
  expect({ width: frame.width, height: frame.height }).toEqual({ width, height })
  expect(spills).toEqual([])

  let hasResizeMark = optional.size > 0
  let photoSlots = 0
  const foundFacts = new Set<string>()

  const walk = (node: SceneNode, bg: RGB | null) => {
    hasResizeMark ||= node.pluginData.some(({ key }) => key === REFLOW_FLIP_KEY)
    if (facts.has(node.name)) {
      foundFacts.add(node.name)
      expect(optional.has(node.id), `fact "${node.name}" must not carry ? or sit inside a ? layer`).toBe(false)
    }
    const solid = node.fills.find((fill) => fill.type === 'SOLID' && fill.visible !== false)
    const nextBg = node.type === 'FRAME' && solid ? solid.color : bg

    if (node.type === 'FRAME') expect(node.layoutMode, node.name).not.toBe('NONE')
    if (node !== frame && !/\bdecor(?:ation)?\b/i.test(node.name)) expect(node.layoutPositioning, node.name).not.toBe('ABSOLUTE')
    if (node.type !== 'FRAME' && node.type !== 'TEXT' && /\bphoto\b/i.test(node.name)) {
      photoSlots++
      expect(
        node.fills.some((fill) => fill.visible !== false && fill.type.startsWith('GRADIENT_')),
        `${node.name} must use a gradient fill`,
      ).toBe(true)
    }
    if (node.type === 'TEXT') {
      expect(allowedFonts.has(node.fontFamily), `${node.name}: ${node.fontFamily}`).toBe(true)
      expect(solid, `${node.name} text fill`).toBeDefined()
      expect(bg, `${node.name} frame bg`).not.toBeNull()
      const ratio = contrast(solid!.color, bg!)
      expect(ratio, `${node.name} (${node.fontSize}px) ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    }
    for (const child of graph.getChildren(node.id)) walk(child, nextBg)
  }
  walk(frame, null)

  expect(hasResizeMark).toBe(true)
  expect(photoSlots).toBeGreaterThan(0)
  expect([...foundFacts].sort()).toEqual([...facts].sort())
}

describe.each(banners)('$file', (banner) => {
  const source = templateSource(banner.file)

  test('has real words and no loose x/y outside decoration layers', () => {
    expect(source).not.toMatch(/\b(lorem|ipsum|dolor sit|placeholder)\b/i)
    const tags = source.match(/<[A-Z](?:"[^"]*"|'[^']*'|[^>"'])*>/g) ?? []
    expect(tags.filter((tag) => /\s[xy]\s*=/.test(tag) && !/name=["'][^"']*\bdecor(?:ation)?\b/i.test(tag))).toEqual([])
  })

  test('parses at target size with auto layout, allowed fonts, contrast and protected facts', async () => {
    await checkBanner(source, banner)
  })
})

test('conference backdrop drops its decorative accent before the main photo and fits at 1512×140', async () => {
  const { hidden, spills } = await resizeTemplate(templateSource('banner-conference-backdrop.jsx'), { width: 1512, height: 140 })
  expect(spills).toEqual([])
  const accentAt = hidden.findIndex((name) => /accent/i.test(name))
  const photoAt = hidden.indexOf('Stage photo?')
  expect(accentAt, `hidden layers: ${hidden.join(', ')}`).toBeGreaterThanOrEqual(0)
  if (photoAt >= 0) expect(accentAt).toBeLessThan(photoAt)
})

test('membership banner keeps annual and monthly billing options visible when resized tight', async () => {
  const { layers, hidden, spills } = await resizeTemplate(templateSource('banner-membership-page-banner.jsx'), { width: 1600, height: 96 })
  expect(spills).toEqual([])
  expect(hidden.some((name) => /plan/i.test(name))).toBe(false)
  const billing = [...layers.values()].find((node) => node.type === 'TEXT' && /annual\s*&\s*monthly/i.test(node.text))
  expect(billing).toBeDefined()
  expect(billing!.visible).toBe(true)
})

test('shop window check fails if either picture slot loses its gradient fill', async () => {
  const shop = banners.find((banner) => banner.file === 'banner-shop-window-banner.jsx')!
  const source = templateSource(shop.file)
  const withoutLoafGradient = source.replace(/<Rectangle name="Loaf photo\?"[^>]+\/>/, '<Rectangle name="Loaf photo?" w="fill" h="fill" bg="#C97D4B" />')
  const withoutPastryGradient = source.replace(/<Rectangle name="Pastry photo"[^>]+\/>/, '<Rectangle name="Pastry photo" w="fill" h="fill" bg="#DDA172" />')
  await expect(checkBanner(withoutLoafGradient, shop)).rejects.toThrow('Loaf photo must use a gradient fill')
  await expect(checkBanner(withoutPastryGradient, shop)).rejects.toThrow('Pastry photo must use a gradient fill')
})
