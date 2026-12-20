import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { createDesignEditor, type SceneNode } from '../src/engine/index.ts'

const invitations = ['housewarming', 'retirement', 'bridal-shower', 'kids-party', 'holiday-party']
const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const fonts = [...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((match) => match[1])

// The editor requests the site's fonts by relative URL, so serve them from disk in Vitest.
beforeAll(() => {
  vi.stubGlobal('fetch', async (path: string) => new Response(readFileSync(new URL('../public' + path, import.meta.url))))
})
afterAll(() => { vi.unstubAllGlobals() })

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (value: number) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(invitations)('%s invitation renders at 5×7 with auto layout, allowed fonts and readable text', async (name) => {
  const source = readFileSync(new URL(`./invitation-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum)\b/i)
  // Rendering replaces authored coordinates with computed positions.
  for (const [tag] of source.matchAll(/<\w+[^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecoration\b/i)
  }

  const { graph, render } = createDesignEditor()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 480, height: 672 })

  const optional: string[] = []
  function check(node: SceneNode, background?: number) {
    if (node.name.endsWith('?')) optional.push(node.name)
    const fill = node.fills[0]
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      if (fill) {
        expect(fill.type, node.name).toBe('SOLID')
        background = luminance(fill.color)
      }
      for (const child of graph.getChildren(node.id)) check(child, background)
    } else if (node.type === 'TEXT') {
      expect(fonts, node.name).toContain(node.fontFamily)
      expect(fill?.type, node.name).toBe('SOLID')
      const ink = luminance(fill!.color)
      const ratio = (Math.max(ink, background!) + 0.05) / (Math.min(ink, background!) + 0.05)
      expect(ratio, node.name).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    } else if (node.name.endsWith('photo?')) {
      expect(fill?.type, node.name).toMatch(/^GRADIENT_/)
    }
  }

  check(root)
  // Gate 0 hides optional layers in reverse order. Keep the photo until last and all event facts throughout.
  expect(optional[0]).toMatch(/photo\?$/)
  for (const layer of optional.slice(1)) {
    expect(layer).toMatch(/^(Tagline|Tribute|Divider|Rule|.+ decoration)\?$/)
  }
})
