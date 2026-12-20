// Rule: every Banner template (part 11, 1 of 2) parses as JSX at its target size, uses auto layout and allowed
// OFL fonts from docs/templates.md, keeps real copy, uses gradients for picture slots, and meets AA contrast.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { platformSize, type PlatformSizeId } from '@hubnx/web-parts/platform-sizes'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const rules = readFileSync(join(root, 'docs', 'templates.md'), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const allowedFonts = new Set([...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((m) => m[1]!.trim()))

const sizeOf = (id: PlatformSizeId) => {
  const entry = platformSize(id)!
  return { width: entry.width, height: entry.height }
}

const banners = [
  { file: 'banner-website-hero.jsx', width: 1440, height: 600 },
  { file: 'banner-linkedin-cover.jsx', ...sizeOf('linkedin.personal-cover') },
  { file: 'banner-x-header.jsx', ...sizeOf('x.header') },
  { file: 'banner-youtube-channel-art.jsx', ...sizeOf('youtube.banner') },
  { file: 'banner-facebook-cover.jsx', ...sizeOf('facebook.cover') },
] as const

type RGB = { r: number; g: number; b: number }
const channel = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const luminance = ({ r, g, b }: RGB) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
const contrast = (a: RGB, b: RGB) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

beforeAll(() => {
  // Serve self-hosted OFL fonts from public/ so the engine renders offline in Node.
  vi.stubGlobal('fetch', async (url: string | URL) => {
    const path = typeof url === 'string' ? url : url.pathname
    if (!path.startsWith('/fonts/')) throw new Error(`Unexpected fetch: ${path}`)
    return new Response(readFileSync(join(root, 'public', decodeURIComponent(path))), { status: 200 })
  })
})
afterAll(() => vi.unstubAllGlobals())

describe.each(banners)('$file', ({ file, width, height }) => {
  const source = readFileSync(join(root, 'templates', file), 'utf8')

  test('has real words and no loose x/y outside decoration layers', () => {
    expect(source).not.toMatch(/\b(lorem|ipsum|dolor sit|placeholder)\b/i)
    const tags = source.match(/<[A-Z][^>]*>/g) ?? []
    expect(tags.filter((tag) => /\b[xy]\s*=/.test(tag) && !/name="[^"]*\bdecor(?:ation)?\b/i.test(tag))).toEqual([])
  })

  test('parses as JSX at target size with auto layout, allowed fonts, resize marks and AA contrast', async () => {
    const { render, graph } = createDesignEditor()
    const rendered = await render(source)
    expect(rendered).toHaveLength(1)
    expect(rendered[0]!.warnings ?? []).toEqual([])

    const frame = graph.getNode(rendered[0]!.id)!
    expect({ width: frame.width, height: frame.height }).toEqual({ width, height })

    let hasResizeMark = false
    let textCount = 0
    const walk = (id: string, bg: RGB | null) => {
      const node = graph.getNode(id)!
      if (node.name.endsWith('⇄') || node.name.endsWith('?')) hasResizeMark = true
      const solid = node.fills.find((fill) => fill.type === 'SOLID' && fill.visible !== false)
      const nextBg = node.type === 'FRAME' && solid ? solid.color : bg

      if (node.type === 'FRAME') expect(node.layoutMode, node.name).not.toBe('NONE')
      if (node !== frame && !/\bdecor(?:ation)?\b/i.test(node.name)) {
        expect(node.layoutPositioning, node.name).not.toBe('ABSOLUTE')
      }
      if (node.type !== 'FRAME' && node.type !== 'TEXT' && /\b(photo|picture|backdrop)\b/i.test(node.name)) {
        expect(node.fills.some((fill) => fill.type.startsWith('GRADIENT_')), node.name).toBe(true)
      }
      if (node.type === 'TEXT') {
        textCount++
        expect(allowedFonts.has(node.fontFamily), `${node.name}: ${node.fontFamily}`).toBe(true)
        expect(solid, `${node.name} text fill`).toBeDefined()
        expect(bg, `${node.name} frame bg`).not.toBeNull()
        const ratio = contrast(solid!.color, bg!)
        const min = node.fontSize >= 24 ? 3 : 4.5
        expect(ratio, `${node.name} (${node.fontSize}px) ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(min)
      }
      for (const childId of node.childIds) walk(childId, nextBg)
    }
    walk(frame.id, null)

    expect(hasResizeMark).toBe(true)
    expect(textCount).toBeGreaterThan(0)
  })
})
