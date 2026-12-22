import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor, type SceneNode } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'
import { templateName } from '../src/engine/template-source.ts'

const facts = {
  bookstore: ['Name', 'Books', 'Town'],
  'law-firm': ['Partners', 'Practice', 'Office'],
  florist: ['Shop name', 'Trade and town'],
  'software-startup': ['Product name'],
  restaurant: ['Red', 'Fin', 'Kitchen', 'Port'],
}

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('## The list')[0]!
const fonts = [...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((match) => match[1])

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (value: number) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(Object.entries(facts))('logo-%s renders with readable text and keeps every fact on resize', async (name, required) => {
  const source = readFileSync(new URL(`./logo-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum)\b/i)
  expect(source).toMatch(/name="[^"]*[⇄?]"/)
  // Layout replaces the coordinates, so check what was authored before rendering.
  for (const [tag] of source.matchAll(/<\w+[^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecoration\b/i)
  }

  const { graph, render } = createDesignEditor()
  useLocalFonts()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 1000, height: 1000 })

  const missing = new Set(required)
  function check(node: SceneNode, background?: number, optionalParent?: string) {
    const optional = node.name.endsWith('?') ? node.name : optionalParent
    const fill = node.fills[0]
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      if (fill) {
        expect(fill.type, node.name).toBe('SOLID')
        background = luminance(fill.color)
      }
      for (const child of graph.getChildren(node.id)) check(child, background, optional)
    } else if (node.type === 'TEXT') {
      const layer = templateName(node.name)
      if (required.includes(layer)) {
        expect(optional, `${layer} must survive resize`).toBeUndefined()
        expect(node.text.trim(), layer).not.toBe('')
        missing.delete(layer)
      }
      expect(fonts, layer).toContain(node.fontFamily)
      expect(fill?.type, layer).toBe('SOLID')
      const ink = luminance(fill!.color)
      const ratio = (Math.max(ink, background!) + 0.05) / (Math.min(ink, background!) + 0.05)
      expect(ratio, layer).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    }
  }
  check(root)
  expect([...missing]).toEqual([])
})
