// Rules for Instagram post templates (2 of 2): valid Design JSX, OFL fonts from docs/templates.md,
// auto layout with no loose x/y outside decoration, reflow/optional marks, real words, and WCAG contrast.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'

const rootDir = fileURLToPath(new URL('..', import.meta.url))
const templatesDir = join(rootDir, 'templates')
const publicFontsDir = join(rootDir, 'public', 'fonts')

const templateFiles = [
  'instagram-post-tip-list.jsx',
  'instagram-post-giveaway.jsx',
  'instagram-post-testimonial.jsx',
  'instagram-post-were-hiring.jsx',
  'instagram-post-opening-hours.jsx',
] as const

interface RGB {
  r: number
  g: number
  b: number
}

interface FillLike {
  type: string
  visible?: boolean
  color?: RGB
  gradientStops?: ReadonlyArray<{ color: RGB }>
}

interface NodeLike {
  id: string
  name: string
  type: string
  parentId?: string | null
  childIds?: readonly string[]
  width: number
  height: number
  layoutMode?: string
  layoutPositioning?: string
  fontFamily?: string
  fontSize?: number
  text?: string
  fills?: readonly FillLike[]
}

/** Reads the allowed OFL font families directly from docs/templates.md's table. */
function readAllowedFonts(): Set<string> {
  const doc = readFileSync(join(rootDir, 'docs', 'templates.md'), 'utf8')
  const section = doc.split('## The fonts')[1]?.split('\n## ')[0] ?? ''
  const families = new Set<string>()
  for (const line of section.split('\n')) {
    const match = /^\|\s*([^|]+?)\s*\|/.exec(line)
    const family = match?.[1]?.trim()
    if (!family || family === 'Family' || /^-+$/.test(family)) continue
    families.add(family)
  }
  return families
}

function relativeLuminance({ r, g, b }: RGB): number {
  const linear = (channel: number) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

function contrastRatio(a: RGB, b: RGB): number {
  const lighter = Math.max(relativeLuminance(a), relativeLuminance(b))
  const darker = Math.min(relativeLuminance(a), relativeLuminance(b))
  return (lighter + 0.05) / (darker + 0.05)
}

function collectNodes(graph: { getNode(id: string): NodeLike | undefined }, rootId: string): NodeLike[] {
  const out: NodeLike[] = []
  const visit = (id: string) => {
    const node = graph.getNode(id)
    if (!node) return
    out.push(node)
    for (const childId of node.childIds ?? []) visit(childId)
  }
  visit(rootId)
  return out
}

function backgroundColorsFor(graph: { getNode(id: string): NodeLike | undefined }, node: NodeLike): RGB[] {
  let parentId = node.parentId
  while (parentId) {
    const parent = graph.getNode(parentId)
    if (!parent) break
    const visibleFills = (parent.fills ?? []).filter((fill) => fill.visible !== false)
    if (visibleFills.length > 0) {
      const top = visibleFills[visibleFills.length - 1]
      if (top.type === 'SOLID' && top.color) return [top.color]
      if (top.gradientStops?.length) return top.gradientStops.map((stop) => stop.color)
    }
    parentId = parent.parentId
  }
  return []
}

function isDecorationName(name: string): boolean {
  return /\bdecor(?:ation)?\b/i.test(name)
}

const loremPattern = /\b(lorem|ipsum|dolor\s+sit|amet|consectetur|adipiscing|placeholder|tbd)\b/i

const allowedFonts = readAllowedFonts()

beforeAll(() => {
  // Serve self-hosted OFL fonts from disk so createDesignEditor().render() runs offline in Vitest.
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const url = String(input)
    if (!url.startsWith('/fonts/')) throw new Error(`Unexpected network fetch in template test: ${url}`)
    const relativePath = decodeURIComponent(url.slice('/fonts/'.length))
    const bytes = readFileSync(join(publicFontsDir, relativePath))
    return new Response(bytes, { status: 200 })
  })
})

afterAll(() => {
  vi.unstubAllGlobals()
})

describe('Instagram post templates (part 7, 2 of 2)', () => {
  test('docs/templates.md lists the allowed OFL font families', () => {
    expect(allowedFonts.size).toBeGreaterThanOrEqual(10)
    expect(allowedFonts.has('Inter')).toBe(true)
  })

  for (const file of templateFiles) {
    describe(file, () => {
      const source = readFileSync(join(templatesDir, file), 'utf8')

      test('parses as 1080×1080 Design JSX with no warnings and meets all template rules', async () => {
        const { graph, render } = createDesignEditor()
        const results = await render(source)
        expect(results).toHaveLength(1)
        expect(results[0].warnings ?? []).toEqual([])

        const nodes = collectNodes(graph as unknown as { getNode(id: string): NodeLike | undefined }, results[0].id)
        const root = nodes[0]
        expect(root.type).toBe('FRAME')
        expect(root.width).toBe(1080)
        expect(root.height).toBe(1080)

        // Every frame uses auto layout, and no non-decoration layer is absolutely positioned.
        for (const node of nodes) {
          if (node.type === 'FRAME') {
            expect(['HORIZONTAL', 'VERTICAL']).toContain(node.layoutMode)
          }
          if (node !== root && !isDecorationName(node.name)) {
            expect(node.layoutPositioning, `${node.name} must not use loose x/y`).not.toBe('ABSOLUTE')
          }
        }

        // Also check raw JSX tags for any x/y/left/top outside a decoration layer.
        for (const match of source.matchAll(/<([A-Z]\w*)\b([^>]*)>/g)) {
          const attrs = match[2]
          const name = /\bname="([^"]+)"/.exec(attrs)?.[1] ?? match[1]
          if (!isDecorationName(name)) {
            expect(attrs, `${name} has loose x/y attribute`).not.toMatch(/\b(?:x|y|left|top)\s*=/)
          }
        }

        // At least one reflowable frame (⇄) or optional layer (?).
        expect(nodes.some((node) => node.name.endsWith('⇄') || node.name.endsWith('?'))).toBe(true)

        // Picture slots ship as shapes with a gradient fill.
        const pictureSlots = nodes.filter((node) => node.type !== 'FRAME' && node.type !== 'TEXT' && /\b(photo|picture)\b/i.test(node.name))
        for (const slot of pictureSlots) {
          const fills = (slot.fills ?? []).filter((fill) => fill.visible !== false)
          expect(fills.some((fill) => fill.type.startsWith('GRADIENT_')), `${slot.name} should use a soft gradient`).toBe(true)
        }

        // Fonts, real words, and WCAG text contrast on every text node.
        const textNodes = nodes.filter((node) => node.type === 'TEXT')
        expect(textNodes.length).toBeGreaterThan(0)

        for (const textNode of textNodes) {
          expect(allowedFonts.has(textNode.fontFamily ?? ''), `Unexpected font "${textNode.fontFamily}" on ${textNode.name}`).toBe(true)
          expect(textNode.text ?? '', `Placeholder text on ${textNode.name}`).not.toMatch(loremPattern)

          const textFill = (textNode.fills ?? []).find((fill) => fill.visible !== false && fill.type === 'SOLID' && fill.color)
          expect(textFill?.color, `Missing solid colour on ${textNode.name}`).toBeDefined()
          const backgrounds = backgroundColorsFor(graph as unknown as { getNode(id: string): NodeLike | undefined }, textNode)
          expect(backgrounds.length, `Missing frame bg behind ${textNode.name}`).toBeGreaterThan(0)

          const minContrast = (textNode.fontSize ?? 16) >= 24 ? 3 : 4.5
          for (const bg of backgrounds) {
            const ratio = contrastRatio(textFill!.color!, bg)
            expect(ratio, `${textNode.name} (${textNode.fontSize}px) contrast ${ratio.toFixed(2)}:1 < ${minContrast}:1`).toBeGreaterThanOrEqual(minContrast)
          }
        }
      })
    })
  }
})
