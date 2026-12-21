import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'
import { templateName } from '../src/engine/template-source.ts'

const facts = {
  'dog-walking-service': ['Service', 'Rate', 'Area and start', 'Hours', 'Contact'],
  'band-gig': ['Band first line', 'Band second line', 'Support', 'Date', 'Times', 'Venue', 'Address', 'Admission', 'Age limit'],
  'car-wash': ['Host', 'Event', 'Car price', 'Car type', 'Truck price', 'Truck type', 'When', 'Where', 'Entry'],
  'book-club': ['Club', 'Title', 'Author', 'When', 'Room', 'Address', 'Entry'],
  'volunteers-wanted': ['Event', 'Headline', 'Task', 'Date', 'Hours', 'Meeting point', 'Supplies', 'Sign up'],
}

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('## The list')[0]!
const fonts = [...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((match) => match[1])

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (value: number) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(Object.entries(facts))('flyer-%s.jsx renders on Letter and keeps its facts readable on resize', async (name, required) => {
  const source = readFileSync(new URL(`./flyer-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum)\b/i)
  expect(source).toMatch(/name="[^"]*[⇄?]"/)
  // Rendering replaces authored coordinates with computed positions.
  for (const [tag] of source.matchAll(/<\w+[^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecoration\b/i)
  }

  const { graph, render } = createDesignEditor()
  useLocalFonts()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 816, height: 1056 })

  const missing = new Set(required)
  function checkFrame(frame: typeof root, background: number) {
    expect(frame.layoutMode, frame.name).not.toBe('NONE')
    for (const node of graph.getChildren(frame.id)) {
      const fill = node.fills[0]
      if (node.type === 'FRAME') {
        checkFrame(node, fill ? luminance(fill.color) : background)
      } else if (node.type === 'TEXT') {
        const layer = templateName(node.name)
        if (required.includes(layer)) {
          const optional = graph.closest(node.id, (ancestor) => ancestor.name.endsWith('?'))
          expect(optional?.name, `${layer} must survive resize`).toBeUndefined()
          missing.delete(layer)
        }
        expect(fonts, node.name).toContain(node.fontFamily)
        expect(fill?.type, node.name).toBe('SOLID')
        const ink = luminance(fill!.color)
        const contrast = (Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05)
        expect(contrast, node.name).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
      } else if (/photo/i.test(node.name)) {
        expect(fill?.type, node.name).toMatch(/^GRADIENT_/)
      }
    }
  }
  checkFrame(root, luminance(root.fills[0]!.color))
  expect([...missing], 'Missing fact layers').toEqual([])
})
