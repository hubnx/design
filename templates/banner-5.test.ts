// Rule: every Banner template (part 11, set 5) parses as JSX at its target size, uses auto layout and allowed
// OFL fonts from docs/templates.md, keeps real copy, uses gradient picture slots, meets AA contrast, and never
// marks a fact layer (or any ancestor of one) as optional with `?`.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'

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
  'banner-membership-page-banner.jsx': ['Club name', 'Price', 'Terms', 'Join CTA'],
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

beforeAll(() => {
  vi.stubGlobal('fetch', async (url: string | URL) => {
    const path = typeof url === 'string' ? url : url.pathname
    if (!path.startsWith('/fonts/')) throw new Error(`Unexpected fetch: ${path}`)
    return new Response(readFileSync(join(root, 'public', decodeURIComponent(path))), { status: 200 })
  })
})
afterAll(() => vi.unstubAllGlobals())

describe.each(banners)('$file', ({ file, width, height }) => {
  const source = readFileSync(join(root, 'templates', file), 'utf8')
  const facts = new Set(banner5Facts[file]!)

  test('has real words and no loose x/y outside decoration layers', () => {
    expect(source).not.toMatch(/\b(lorem|ipsum|dolor sit|placeholder)\b/i)
    const tags = source.match(/<[A-Z](?:"[^"]*"|'[^']*'|[^>"'])*>/g) ?? []
    expect(tags.filter((tag) => /\s[xy]\s*=/.test(tag) && !/name=["'][^"']*\bdecor(?:ation)?\b/i.test(tag))).toEqual([])
  })

  test('parses at target size with auto layout, allowed fonts, contrast and protected facts', async () => {
    const { render, graph } = createDesignEditor()
    const rendered = await render(source)
    expect(rendered).toHaveLength(1)
    expect(rendered[0]!.warnings ?? []).toEqual([])

    const frame = graph.getNode(rendered[0]!.id)!
    expect({ width: frame.width, height: frame.height }).toEqual({ width, height })

    let hasResizeMark = false
    let hasGradientSlot = false
    const foundFacts = new Set<string>()

    const walk = (id: string, bg: RGB | null, insideOptional: boolean) => {
      const node = graph.getNode(id)!
      const optional = insideOptional || node.name.endsWith('?')
      if (node.name.endsWith('⇄') || node.name.endsWith('?')) hasResizeMark = true
      if (facts.has(node.name)) {
        foundFacts.add(node.name)
        expect(optional, `fact "${node.name}" must not carry ? or sit inside a ? layer`).toBe(false)
      }
      const solid = node.fills.find((fill) => fill.type === 'SOLID' && fill.visible !== false)
      const nextBg = node.type === 'FRAME' && solid ? solid.color : bg

      if (node.type === 'FRAME') expect(node.layoutMode, node.name).not.toBe('NONE')
      if (node !== frame && !/\bdecor(?:ation)?\b/i.test(node.name)) expect(node.layoutPositioning, node.name).not.toBe('ABSOLUTE')
      if (node.type !== 'FRAME' && node.type !== 'TEXT' && node.fills.some((fill) => fill.visible !== false && fill.type.startsWith('GRADIENT_'))) hasGradientSlot = true
      if (node.type === 'TEXT') {
        expect(allowedFonts.has(node.fontFamily), `${node.name}: ${node.fontFamily}`).toBe(true)
        expect(solid, `${node.name} text fill`).toBeDefined()
        expect(bg, `${node.name} frame bg`).not.toBeNull()
        const ratio = contrast(solid!.color, bg!)
        expect(ratio, `${node.name} (${node.fontSize}px) ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
      }
      for (const childId of node.childIds) walk(childId, nextBg, optional)
    }
    walk(frame.id, null, false)

    expect(hasResizeMark).toBe(true)
    expect(hasGradientSlot).toBe(true)
    expect([...foundFacts].sort()).toEqual([...facts].sort())
  })
})
