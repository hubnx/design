import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor, type SceneNode } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'
import { templateName } from '../src/engine/template-source.ts'

const facts = {
  'strengths-and-weaknesses': ['Market', 'Survey', 'Strengths', 'Selection', 'Loyalty', 'Weaknesses', 'Access', 'Payment'],
  'before-and-after': ['Measure', 'Trial', 'Before period', 'Before wait', 'After period', 'After wait'],
  'testimonial': ['Testimonial', 'Visitor name', 'Repair session'],
  'next-steps': ['Event', 'Booking deadline', 'Price and booking', 'Art deadline', 'Send artwork', 'Session date', 'Arrival', 'Venue'],
  'picture-grid': ['Show', 'Maker', 'Gallery and dates'],
}

const rules = readFileSync('docs/templates.md', 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('## The list')[0]!
const fonts = [...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((match) => match[1])

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (value: number) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(Object.entries(facts))('slide-%s renders legibly and keeps its facts on resize', async (name, required) => {
  const source = readFileSync(`templates/slide-${name}.jsx`, 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum)\b/i)
  expect(source).toMatch(/name="[^"]*[⇄?]"/)
  // Layout replaces authored coordinates with computed positions in the graph.
  for (const [tag] of source.matchAll(/<\w+[^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecoration\b/i)
  }

  const { graph, render } = createDesignEditor()
  useLocalFonts()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 1920, height: 1080 })

  const missing = new Set(required)
  const optionalLayers: string[] = []
  function check(node: SceneNode, background: number, optionalParent?: string) {
    const canDrop = node.name.endsWith('?')
    if (canDrop) optionalLayers.push(node.name)
    const optional = canDrop ? node.name : optionalParent
    const fill = node.fills[0]
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      const paper = fill ? luminance(fill.color) : background
      for (const child of graph.getChildren(node.id)) check(child, paper, optional)
    } else if (node.type === 'TEXT') {
      const label = templateName(node.name)
      if (required.includes(label)) {
        expect(optional, label).toBeUndefined()
        missing.delete(label)
      }
      expect(fonts, node.name).toContain(node.fontFamily)
      expect(fill?.type, node.name).toBe('SOLID')
      const ink = luminance(fill!.color)
      const contrast = (Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05)
      expect(contrast, node.name).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    } else if (/\b(photo|portrait)\b/i.test(node.name)) {
      expect(fill?.type, node.name).toMatch(/^GRADIENT_/)
    }
  }

  check(root, luminance(root.fills[0]!.color))
  expect([...missing], 'Missing fact layers').toEqual([])
  if (name === 'picture-grid') {
    // Gate 0 hides the last optional layer first.
    expect(optionalLayers).toEqual(['Collection photo?', 'Close-ups?'])
  }
})
