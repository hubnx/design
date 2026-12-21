import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor, type SceneNode } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'

const facts = {
  baptism: ['Event', 'Name', 'Date and time', 'Church', 'Address', 'RSVP'],
  'pool-party': ['Event', 'Date', 'Time', 'Address', 'RSVP'],
  'book-launch': ['Event', 'Title', 'Author', 'Date and time', 'Venue', 'Admission'],
  'tea-party': ['Event', 'Date and time', 'Address', 'RSVP'],
  'class-reunion': ['School', 'Class', 'Event', 'Price', 'Date and time', 'Venue', 'RSVP'],
}

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const fonts = [...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((match) => match[1])

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (value: number) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(Object.entries(facts))('%s invitation is readable and keeps its facts on resize', async (name, required) => {
  const source = readFileSync(new URL(`./invitation-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum)\b/i)
  // Auto layout replaces authored coordinates in the rendered graph.
  for (const [tag] of source.matchAll(/<\w+[^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecoration\b/i)
  }

  const { graph, render } = createDesignEditor()
  useLocalFonts()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 480, height: 672 })

  const permanentText: string[] = []
  const optional: string[] = []
  function check(node: SceneNode, background?: number, mayDrop = false) {
    if (node.name.endsWith('?')) {
      optional.push(node.name)
      mayDrop = true
    }
    const fill = node.fills[0]
    if (node.type === 'FRAME' || node.type === 'TEXT') {
      // The contrast calculation below uses opaque colours.
      expect(node.opacity * (fill?.opacity ?? 1), node.name).toBe(1)
    }
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      if (fill) {
        expect(fill.type, node.name).toBe('SOLID')
        background = luminance(fill.color)
      }
      for (const child of graph.getChildren(node.id)) check(child, background, mayDrop)
    } else if (node.type === 'TEXT') {
      if (!mayDrop) permanentText.push(node.name)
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
  expect(permanentText).toEqual(expect.arrayContaining(required))
  // Gate 0 hides layers in reverse order, so every picture precedes the optional extras.
  const photos = optional.filter((layer) => layer.endsWith('photo?'))
  expect(photos.length).toBeGreaterThan(0)
  expect(optional.slice(0, photos.length)).toEqual(photos)
})
