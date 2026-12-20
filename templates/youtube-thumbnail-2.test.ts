import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'
import { fontCatalogue } from '../src/engine/font-catalogue.ts'

const templates = ['tutorial-step', 'vlog-day', 'podcast-episode', 'gaming', 'news-explainer']
const fonts = new Set(['Inter', ...Object.keys(fontCatalogue)]) // Inter comes with the engine.

// In Node, serve the editor's same-origin font requests from the site's public folder.
beforeAll(() => {
  vi.stubGlobal('fetch', async (url: string) => {
    const file = new URL(`../public${decodeURIComponent(url)}`, import.meta.url)
    return new Response(readFileSync(file))
  })
})
afterAll(() => {
  vi.unstubAllGlobals()
})

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (channel: number) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(templates)('%s renders at thumbnail size with approved fonts, auto layout and readable text', async (name) => {
  const source = readFileSync(new URL(`./youtube-thumbnail-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/lorem\s+ipsum/i)
  expect(source).toMatch(/name="[^"]*[⇄?]"/)
  for (const [tag] of source.matchAll(/<[^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name="[^"]*decoration/i)
  }

  const { render, graph, page } = createDesignEditor()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0].warnings ?? []).toEqual([])
  const [root] = graph.getChildren(page.id)
  expect(root).toMatchObject({ type: 'FRAME', width: 1280, height: 720 })

  function checkFrame(frame: typeof root, background: number) {
    expect(frame.layoutMode, frame.name).not.toBe('NONE')
    for (const node of graph.getChildren(frame.id)) {
      const fill = node.fills[0]
      if (node.type === 'FRAME') checkFrame(node, fill ? luminance(fill.color) : background)
      if (node.type !== 'TEXT') continue
      expect(fonts.has(node.fontFamily), node.fontFamily).toBe(true)
      const foreground = luminance(fill.color)
      const contrast = (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05)
      expect(contrast, node.name).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    }
  }
  checkFrame(root, luminance(root.fills[0].color))
})
