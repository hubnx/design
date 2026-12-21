import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'
import { templateName } from '../src/engine/template-source.ts'

const facts = {
  'diy-project': ['Material', 'Project', 'Cost'],
  'car-review': ['Location', 'Year and model', 'Question', 'Price'],
  'music-cover': ['Song', 'Cover type', 'Performer'],
  'money-tips': ['Headline', 'Amount', 'Time span'],
  challenge: ['Duration', 'Unit', 'Rule'],
}

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const fonts = [...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((row) => row[1])

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (channel: number) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(Object.entries(facts))('%s renders with readable text and keeps every fact on resize', async (name, required) => {
  const file = new URL(`./youtube-thumbnail-${name}.jsx`, import.meta.url)
  const source = readFileSync(file, 'utf8')
  expect(source).not.toMatch(/lorem\s+ipsum/i)
  expect(source).toMatch(/name="[^"]*[⇄?]"/)
  for (const [tag] of source.matchAll(/<[^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name="[^"]*\bdecoration\b/i)
  }

  const { render, graph, page } = createDesignEditor()
  useLocalFonts()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const root = graph.getChildren(page.id)[0]!
  expect(root).toMatchObject({ type: 'FRAME', width: 1280, height: 720 })

  const found = new Set<string>()
  function checkLayer(node: typeof root, background: number, optionalParent = false) {
    const optional = optionalParent || node.name.endsWith('?')
    const fill = node.fills[0]
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      const surface = fill ? luminance(fill.color) : background
      for (const child of graph.getChildren(node.id)) checkLayer(child, surface, optional)
    }
    if (node.type !== 'TEXT') return
    const layer = templateName(node.name)
    if (required.includes(layer)) {
      expect(optional, layer).toBe(false)
      found.add(layer)
    }
    expect(fonts, layer).toContain(node.fontFamily)
    expect(fill?.type, layer).toBe('SOLID')
    const ink = luminance(fill!.color)
    const ratio = (Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05)
    expect(ratio, layer).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
  }

  checkLayer(root, luminance(root.fills[0]!.color))
  expect(found).toEqual(new Set(required))
})
