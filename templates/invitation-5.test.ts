import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor, type SceneNode } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'

const facts = {
  'first-birthday': ['Event', 'Date and time', 'Address', 'RSVP'],
  quinceanera: ['Event', 'Name', 'Date and time', 'Venue', 'RSVP'],
  'art-opening': ['Event', 'Title', 'Artist', 'Date', 'Time', 'Venue', 'Address', 'Admission'],
  'wine-tasting': ['Event', 'Wines', 'Date and time', 'Venue', 'Address', 'Price and age', 'Booking'],
  potluck: ['Event', 'Date and time', 'Address', 'What to bring', 'RSVP'],
}

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const fonts = [...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((match) => match[1])

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (value: number) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(Object.entries(facts))('%s invitation renders legibly and keeps every fact on resize', async (name, required) => {
  const source = readFileSync(new URL(`./invitation-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum)\b/i)
  // The rendered graph only has computed positions.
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

  const optional: string[] = []
  const permanentText: string[] = []
  function check(node: SceneNode, background?: number, optionalParent = false) {
    const marked = node.name.endsWith('?')
    if (marked) optional.push(node.name)
    const canDrop = optionalParent || marked
    const fill = node.fills[0]
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      if (fill) {
        expect(fill.type, node.name).toBe('SOLID')
        background = luminance(fill.color)
      }
      for (const child of graph.getChildren(node.id)) check(child, background, canDrop)
    } else if (node.type === 'TEXT') {
      if (!canDrop) permanentText.push(node.name)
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
  // Gate 0 drops the last optional layer first.
  expect(optional[0]).toMatch(/photo\?$/)
  for (const fact of required) expect(permanentText, fact).toContain(fact)
})
