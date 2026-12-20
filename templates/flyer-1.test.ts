// Rule: every Flyer template parses, uses auto layout and allowed OFL fonts, keeps real copy, and meets contrast (docs/templates.md).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { fontCatalogue } from '../src/engine/font-catalogue.ts'
import { createDesignEditor } from '../src/engine/index.ts'

const root = new URL('..', import.meta.url).pathname
const allowedFonts = new Set(['Inter', ...Object.keys(fontCatalogue)])
const templates = [
  'flyer-bake-sale.jsx',
  'flyer-yard-sale.jsx',
  'flyer-lost-pet.jsx',
  'flyer-class-or-workshop.jsx',
  'flyer-church-event.jsx',
]

type RGB = { r: number; g: number; b: number }
const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const luminance = ({ r, g, b }: RGB) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
const contrast = (a: RGB, b: RGB) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

beforeAll(() => {
  const realFetch = globalThis.fetch
  vi.stubGlobal('fetch', (url: string | URL | Request, init?: RequestInit) => {
    const path = typeof url === 'string' ? url : url instanceof URL ? url.pathname : url.url
    if (path.startsWith('/fonts/')) {
      return Promise.resolve(new Response(readFileSync(join(root, 'public', decodeURIComponent(path))), { status: 200 }))
    }
    return realFetch(url, init)
  })
})
afterAll(() => vi.unstubAllGlobals())

describe.each(templates)('%s', (file) => {
  const source = readFileSync(join(root, 'templates', file), 'utf8')

  test('has no lorem ipsum and no x/y outside decoration layers', () => {
    expect(source).not.toMatch(/\b(lorem|ipsum|dolor sit|placeholder)\b/i)
    const tags = source.match(/<[A-Z][^>]*>/g) ?? []
    const badPos = tags.filter((tag) => /\b[xy]\s*=/.test(tag) && !/name="[^"]*decor/i.test(tag))
    expect(badPos).toEqual([])
  })

  test('parses as JSX with auto layout, allowed fonts, gradient picture slot, resize marks and AA contrast', async () => {
    const { render, graph } = createDesignEditor()
    const rendered = await render(source)
    expect(rendered).toHaveLength(1)
    expect(rendered[0]!.warnings ?? []).toEqual([])

    const frame = graph.getNode(rendered[0]!.id)!
    expect({ w: frame.width, h: frame.height }).toEqual({ w: 816, h: 1056 })

    let hasResizeMark = false
    let hasGradientSlot = false
    const walk = (id: string, bg: RGB | null) => {
      const node = graph.getNode(id)!
      if (node.name.endsWith('⇄') || node.name.endsWith('?')) hasResizeMark = true
      const solid = node.fills.find((fill) => fill.type === 'SOLID' && fill.visible !== false)
      const nextBg = node.type === 'FRAME' && solid ? solid.color : bg

      if (node.type === 'FRAME') expect(node.layoutMode, node.name).not.toBe('NONE')
      if (node.type === 'RECTANGLE' && node.fills.some((fill) => fill.type.startsWith('GRADIENT_'))) hasGradientSlot = true
      if (node.type === 'TEXT') {
        expect(allowedFonts.has(node.fontFamily), `${node.name}: ${node.fontFamily}`).toBe(true)
        expect(solid, `${node.name} text fill`).toBeDefined()
        expect(bg, `${node.name} ancestor bg`).not.toBeNull()
        const ratio = contrast(solid!.color, bg!)
        const min = node.fontSize >= 24 ? 3 : 4.5
        expect(ratio, `${node.name} (${node.fontSize}px) contrast ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(min)
      }
      for (const childId of node.childIds) walk(childId, nextBg)
    }
    walk(frame.id, null)

    expect(hasResizeMark).toBe(true)
    expect(hasGradientSlot).toBe(true)
  })
})
