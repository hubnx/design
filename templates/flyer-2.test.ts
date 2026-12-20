import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { createDesignEditor } from '../src/engine'

const flyers = ['tutoring', 'cleaning-service', 'grand-opening', 'fundraiser', 'open-house']
const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1].split('## The list')[0]
const fonts = [...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((match) => match[1])

// Node has no site origin for the editor's /fonts/ requests.
beforeAll(() => {
  vi.stubGlobal('fetch', async (path: string) => new Response(readFileSync(new URL('../public' + path, import.meta.url))))
})
afterAll(() => { vi.unstubAllGlobals() })

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (value: number) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(flyers)('%s flyer renders at Letter size with allowed fonts, auto layout and readable text', async (name) => {
  const source = readFileSync(new URL(`./flyer-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/lorem\s+ipsum/i)
  // Rendering replaces authored coordinates with computed positions.
  for (const [tag] of source.matchAll(/<\w+[^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*decoration/i)
  }

  const { graph, render } = createDesignEditor()
  const [result] = await render(source)
  expect(result.warnings).toBeUndefined()
  const root = graph.getNode(result.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 816, height: 1056 })
  expect(root.layoutMode).not.toBe('NONE')

  function checkLayers(parentId: string, background: number) {
    for (const node of graph.getChildren(parentId)) {
      const fill = node.fills[0]
      if (node.type === 'FRAME') {
        expect(node.layoutMode, node.name).not.toBe('NONE')
        checkLayers(node.id, fill ? luminance(fill.color) : background)
      } else if (node.type === 'TEXT') {
        expect(fonts, node.name).toContain(node.fontFamily)
        const ink = luminance(fill.color)
        const contrast = (Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05)
        expect(contrast, node.name).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
      }
    }
  }
  checkLayers(root.id, luminance(root.fills[0].color))
})
