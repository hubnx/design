import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'

const facts = {
  'flash-sale-countdown': [
    'Shop', 'Sale', 'Hour count', 'Hours label', 'Minute count', 'Minutes label', 'Discount', 'Deadline', 'How to buy',
  ],
  'customer-review': ['Customer', 'Service and date', 'Five stars', 'Review text', 'Business'],
  'menu-special': ['Dish', 'Ingredients', 'Price', 'Restaurant and address', 'Service'],
  'class-schedule': [
    'Date', 'Title', 'Venue', 'Ballet', 'Ballet time', 'Tap', 'Tap time', 'Jazz', 'Jazz time', 'Fee', 'Booking method',
  ],
  'community-poll': ['Shop', 'Question', 'Choice A', 'Choice B', 'Reply', 'Deadline'],
}

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const fonts = Array.from(fontTable.matchAll(/^\| ([^|]+?) \|/gm), match => match[1]).slice(1)

type RGB = { r: number; g: number; b: number }

function luminance({ r, g, b }: RGB) {
  const linear = (channel: number) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(Object.entries(facts))('%s uses readable auto layout and keeps its facts on resize', async (post, required) => {
  const source = readFileSync(new URL(`./instagram-post-${post}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum)\b/i)
  for (const [tag] of source.matchAll(/<[A-Z][^>]*\s(?:x|y)\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name="[^"]*\bdecoration\b/i)
  }

  const { graph, render } = createDesignEditor()
  useLocalFonts()
  const roots = await render(source)
  expect(roots).toHaveLength(1)
  const [root] = roots
  expect(root!.warnings ?? []).toEqual([])
  expect(graph.getNode(root!.id)).toMatchObject({ type: 'FRAME', width: 1080, height: 1080 })

  const permanent = new Set<string>()
  let hasResizeMark = false
  function check(id: string, background?: RGB, optional = false) {
    const node = graph.getNode(id)!
    const { name } = node
    if (/[⇄?]$/.test(name)) hasResizeMark = true
    const canDrop = optional || name.endsWith('?')
    if (!canDrop && node.type !== 'FRAME') permanent.add(name)

    const fill = node.fills.findLast(paint => paint.visible)
    if (node.type === 'FRAME') {
      expect(['HORIZONTAL', 'VERTICAL'], name).toContain(node.layoutMode)
      if (fill) expect(fill.type, name).toBe('SOLID')
      for (const child of node.childIds) check(child, fill?.color ?? background, canDrop)
    } else if (node.type === 'TEXT') {
      expect(fonts, name).toContain(node.fontFamily)
      expect(fill?.type, name).toBe('SOLID')
      const ink = luminance(fill!.color)
      const paper = luminance(background!)
      const contrast = (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05)
      expect(contrast, name).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    } else if (/\b(photo|picture)\b/i.test(name)) {
      expect(fill?.type, name).toMatch(/^GRADIENT_/)
    }
  }
  check(root!.id)
  expect(hasResizeMark).toBe(true)
  for (const name of required) expect(permanent, name).toContain(name)
})
