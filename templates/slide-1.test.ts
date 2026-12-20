import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'

const slides = ['title', 'section', 'three-points', 'quote', 'big-number']
const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('## The list')[0]!
const fonts = [...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((match) => match[1])

// Serve the editor's same-origin font requests from disk in Node.
beforeAll(() => {
  vi.stubGlobal('fetch', async (path: string) => new Response(readFileSync(new URL('../public' + path, import.meta.url))))
})
afterAll(() => { vi.unstubAllGlobals() })

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (value: number) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(slides)('slide-%s.jsx renders at 1920×1080 with auto layout, approved fonts and readable text', async (name) => {
  const source = readFileSync(new URL(`./slide-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum)\b/i)
  expect(source).toMatch(/name="[^"]*[⇄?]"/)
  // Authored coordinates are indistinguishable from computed positions after layout.
  for (const [tag] of source.matchAll(/<\w+[^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecoration\b/i)
  }

  const { graph, render } = createDesignEditor()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 1920, height: 1080 })

  function checkFrame(frame: typeof root, background: number) {
    expect(frame.layoutMode, frame.name).not.toBe('NONE')
    for (const node of graph.getChildren(frame.id)) {
      const fill = node.fills[0]
      if (node.type === 'FRAME') {
        checkFrame(node, fill ? luminance(fill.color) : background)
      } else if (node.type === 'TEXT') {
        expect(fonts, node.name).toContain(node.fontFamily)
        expect(fill?.type, node.name).toBe('SOLID')
        const ink = luminance(fill!.color)
        const contrast = (Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05)
        expect(contrast, node.name).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
      } else if (/\b(photo|picture|portrait)\b/i.test(node.name)) {
        expect(fill?.type, node.name).toMatch(/^GRADIENT_/)
      }
    }
  }
  checkFrame(root, luminance(root.fills[0]!.color))
})
