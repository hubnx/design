// Rule: Poster templates (part 10, set 4) parse as 1056×1632 Design JSX with auto layout, OFL fonts from
// docs/templates.md, resize marks, gradient picture slots, real copy, AA contrast, and non-optional facts.
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'

export const posterFactLayers: Record<string, readonly string[]> = {
  'poster-film-festival.jsx': ['Organizer', 'Dates', 'Event name', 'Price', 'Single ticket', 'Venue', 'Showtimes', 'Website'],
  'poster-blood-drive.jsx': ['Host', 'Entry', 'Event name', 'Impact', 'Date', 'Hours', 'Venue', 'Address', 'Book online', 'Book phone'],
  'poster-open-mic-night.jsx': ['Host', 'Price', 'Event name', 'Day', 'Date', 'Time', 'Address', 'Contact'],
  'poster-college-club-fair.jsx': ['Campus', 'Event name', 'Entry', 'Date', 'Hours', 'Venue', 'Contact'],
  'poster-hiking-club.jsx': ['Club name', 'Event name', 'Price', 'Guest price', 'Date', 'Time', 'Place', 'Address', 'RSVP', 'Guide'],
}

const fontTable = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8').split('## The fonts')[1]!.split('\n## ')[0]!
const allowedFonts = new Set(
  [...fontTable.matchAll(/^\|\s*([^|]+?)\s*\|/gm)].map((m) => m[1]!.trim()).filter((n) => n && n !== 'Family' && !/^-+$/.test(n)),
)

type RGB = { r: number; g: number; b: number }
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const lum = ({ r, g, b }: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
const blend = (fg: RGB, bg: RGB, a: number): RGB => ({ r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a) })
const contrast = (a: RGB, b: RGB) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi! + 0.05) / (lo! + 0.05) }

beforeAll(() => {
  vi.stubGlobal('fetch', async (url: string | URL) => {
    const path = typeof url === 'string' ? url : url.pathname
    return new Response(readFileSync(new URL(`../public${decodeURIComponent(path)}`, import.meta.url)))
  })
})
afterAll(() => { vi.unstubAllGlobals() })

test.each(Object.entries(posterFactLayers))('%s follows template rules and keeps facts non-optional', async (file, facts) => {
  const source = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum|dolor\s+sit|consectetur|placeholder|tbd)\b/i)
  for (const [tag] of source.matchAll(/<[A-Z](?:[^>"']|"[^"]*"|'[^']*')*>/g)) {
    if (/\s(?:x|y)\s*=/.test(tag)) expect(tag, `${file} loose x/y`).toMatch(/name=["'][^"']*\bdecor(?:ation)?\b/i)
  }

  const { graph, render } = createDesignEditor()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])

  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 1056, height: 1632 })

  let hasResizeMark = false
  let hasGradientSlot = false
  const foundFacts = new Set<string>()

  function check(id: string, bg: RGB | null) {
    const node = graph.getNode(id)!
    if (node.name.endsWith('⇄') || node.name.endsWith('?')) hasResizeMark = true
    if (id !== root.id && !/\bdecor(?:ation)?\b/i.test(node.name)) {
      expect(node.layoutPositioning, node.name).not.toBe('ABSOLUTE')
    }

    const fills = (node.fills ?? []).filter((f) => f.visible !== false)
    expect(fills.some((f) => f.type === 'IMAGE'), `${node.name} stock image`).toBe(false)
    if (fills.some((f) => f.type.startsWith('GRADIENT_'))) hasGradientSlot = true
    const topSolid = [...fills].reverse().find((f) => f.type === 'SOLID')
    const nextBg = node.type === 'FRAME' && topSolid
      ? bg && (topSolid.opacity ?? 1) < 1 ? blend(topSolid.color, bg, topSolid.opacity ?? 1) : topSolid.color
      : bg

    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
    } else if (node.type === 'TEXT') {
      expect(allowedFonts.has(node.fontFamily), `${node.name}: ${node.fontFamily}`).toBe(true)
      expect(topSolid, `${node.name} fill`).toBeDefined()
      expect(nextBg, `${node.name} bg`).not.toBeNull()
      const fg = blend(topSolid!.color, nextBg!, (topSolid!.opacity ?? 1) * (node.opacity ?? 1))
      const ratio = contrast(fg, nextBg!)
      expect(ratio, `${node.name} (${node.fontSize}px): ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    }

    if (facts.includes(node.name)) {
      foundFacts.add(node.name)
      expect(graph.closest(node.id, (layer) => layer.name.endsWith('?'))?.name, `${node.name} must not drop`).toBeUndefined()
    }

    for (const childId of node.childIds) check(childId, nextBg)
  }

  check(root.id, null)
  expect([...foundFacts].sort()).toEqual([...facts].sort())
  expect(hasResizeMark).toBe(true)
  expect(hasGradientSlot).toBe(true)
})
