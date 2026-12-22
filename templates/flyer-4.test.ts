import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor, type SceneNode } from '../src/engine'
import { useLocalFonts } from '../src/engine/node-fonts'
import { templateName } from '../src/engine/template-source'

const facts = {
  'farm-stand': [
    'Farm', 'Headline', 'Hours', 'Tomato variety', 'Tomato price', 'Berry variety',
    'Berry price', 'Herb variety', 'Herb price', 'Address', 'Payment',
  ],
  'pet-adoption-day': ['Headline', 'Schedule', 'Shelter', 'Address', 'Fee', 'Entry'],
  'computer-repair': ['Business', 'Device', 'Service', 'Fee', 'Credit', 'Drop-off', 'Hours', 'Contact'],
  'lawn-care': ['Business', 'Service', 'Rate', 'Scope', 'Area and start', 'Contact'],
  'summer-camp': ['Camp name', 'Program', 'Dates', 'Hours and place', 'Ages and cost', 'Registration'],
}

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1].split('## The list')[0]
const fonts = [...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((match) => match[1])

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (value: number) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(Object.entries(facts))('%s renders at Letter size and keeps its facts readable on resize', async (name, required) => {
  const source = readFileSync(new URL(`./flyer-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum)\b/i)
  // The graph only has computed positions, so check authored coordinates in the JSX.
  for (const [tag] of source.matchAll(/<\w+[^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*decoration/i)
  }

  const { graph, render } = createDesignEditor()
  useLocalFonts()
  const roots = await render(source)
  expect(roots).toHaveLength(1)
  expect(roots[0].warnings ?? []).toEqual([])
  const root = graph.getNode(roots[0].id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 816, height: 1056 })

  const found = new Set<string>()
  let canReflow = false
  function check(node: SceneNode, background: number, optionalParent?: string) {
    const optional = node.name.endsWith('?') ? node.name : optionalParent
    if (optional || node.name.endsWith('⇄')) canReflow = true
    const fill = node.fills[0]
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      const nextBackground = fill ? luminance(fill.color) : background
      for (const child of graph.getChildren(node.id)) check(child, nextBackground, optional)
    } else if (node.type === 'TEXT') {
      const label = templateName(node.name)
      if (required.includes(label)) {
        expect(optional, `${label} would disappear with ${optional}`).toBeUndefined()
        found.add(label)
      }
      expect(fonts, label).toContain(node.fontFamily)
      const ink = luminance(fill.color)
      const contrast = (Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05)
      expect(contrast, label).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    } else if (node.name.includes('photo')) {
      expect(fill.type, node.name).toMatch(/^GRADIENT_/)
    }
  }

  check(root, luminance(root.fills[0].color))
  expect(found).toEqual(new Set(required))
  expect(canReflow).toBe(true)
})
