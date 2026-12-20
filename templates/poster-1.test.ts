// Rules: docs/templates.md — auto layout, OFL fonts from the table, gradient picture slots, real words, WCAG contrast.
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'

const templates = [
  'poster-concert.jsx',
  'poster-school-event.jsx',
  'poster-movie-night.jsx',
  'poster-safety-notice.jsx',
  'poster-science-fair.jsx',
]

const fontsSection = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
  .split('## The fonts')[1]!
  .split('\n## ')[0]!
const allowedFonts = new Set(
  [...fontsSection.matchAll(/^\| ([^|\n]+) \|/gm)]
    .map((match) => match[1]!.trim())
    .filter((name) => name !== 'Family' && !/^-+$/.test(name)),
)

const placeholderText = /\b(lorem|ipsum|dolor sit|consectetur|placeholder|tbd)\b/i

type Rgb = { r: number; g: number; b: number }
const linear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const luminance = ({ r, g, b }: Rgb) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
const contrastRatio = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

const originalFetch = globalThis.fetch

beforeAll(() => {
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url
    return new Response(readFileSync(new URL(`../public${decodeURIComponent(url)}`, import.meta.url)), { status: 200 })
  }) as typeof fetch
})

afterAll(() => {
  globalThis.fetch = originalFetch
})

describe.each(templates)('%s', (file) => {
  test('parses as JSX and follows template rules', async () => {
    const source = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')
    // Check source for authored x/y coordinates (rendered root defaults to 0,0, which hides x={0}/y={0}).
    for (const [tag] of source.matchAll(/<[A-Z][^>]*\s(?:x|y)\s*=[^>]*>/g)) {
      expect(tag, `${file} has loose x/y outside decoration`).toMatch(/name=["'][^"']*\bdecor(?:ation)?\b/i)
    }

    const { graph, render } = createDesignEditor()
    const [rootResult] = await render(source)

    expect(rootResult).toBeDefined()
    expect(rootResult!.warnings ?? []).toEqual([])

    const root = graph.getNode(rootResult!.id)!
    expect([root.width, root.height]).toEqual([1056, 1632])

    let hasResizeMark = false
    let hasGradientSlot = false

    const visit = (id: string, bg: Rgb | undefined, isRoot: boolean) => {
      const node = graph.getNode(id)!
      const solidFill = node.fills.find((fill) => fill.visible && fill.type === 'SOLID')
      const nextBg = node.type === 'TEXT' ? bg : (solidFill?.color ?? bg)

      if (node.name.endsWith('⇄') || node.name.endsWith('?')) hasResizeMark = true
      if (node.fills.some((fill) => fill.visible && fill.type.startsWith('GRADIENT_'))) hasGradientSlot = true

      if (node.type === 'FRAME') expect(node.layoutMode, `${node.name} must use auto layout`).not.toBe('NONE')

      const isDecoration = /\bdecor(?:ation)?\b/i.test(node.name)
      if (!isDecoration && !isRoot) {
        expect(node.layoutPositioning, `${node.name} has loose x/y`).not.toBe('ABSOLUTE')
      }

      if (node.type === 'TEXT') {
        expect(allowedFonts.has(node.fontFamily), `Font "${node.fontFamily}" not in docs/templates.md`).toBe(true)
        expect(node.text, `Placeholder text in "${node.name}"`).not.toMatch(placeholderText)
        expect(solidFill?.color, `Text "${node.name}" needs a solid fill`).toBeDefined()
        expect(bg, `Text "${node.name}" needs an ancestor background`).toBeDefined()
        const minContrast = node.fontSize >= 24 ? 3 : 4.5
        expect(contrastRatio(solidFill!.color, bg!), `${node.name} contrast`).toBeGreaterThanOrEqual(minContrast)
      }

      for (const childId of node.childIds) visit(childId, nextBg, false)
    }

    visit(root.id, undefined, true)
    expect(hasResizeMark, 'needs at least one ⇄ frame or ? layer').toBe(true)
    expect(hasGradientSlot, 'needs a gradient picture slot').toBe(true)
  })
})
