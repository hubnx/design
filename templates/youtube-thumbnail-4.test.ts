import { readFileSync } from 'node:fs'
import { parseSync, Visitor } from 'vite'
import { expect, test } from 'vitest'
import { createDesignEditor, type SceneNode } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'

const facts = {
  'fitness-transformation': ['Start', 'First count', 'Progress', 'Best count', 'Exercise', 'Finish'],
  'product-comparison': ['Question', 'Dripper', 'Dripper price', 'Press', 'Press price'],
  'beginners-guide': ['Level', 'Topic'],
  'live-stream': ['Format', 'Concert', 'Artist and venue', 'Date and time'],
  storytime: ['Story'],
}

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const fonts = [...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((row) => row[1])

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (channel: number) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(Object.entries(facts))('%s keeps its facts, auto layout, approved fonts and readable text', async (name, required) => {
  const file = `youtube-thumbnail-${name}.jsx`
  const source = readFileSync(new URL(file, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum)\b/i)
  expect(source).toMatch(/name="[^"]*[⇄?]"/)

  // Layout replaces authored coordinates. Check the original props before rendering.
  const { program, errors } = parseSync(file, source)
  expect(errors).toEqual([])
  new Visitor({
    JSXOpeningElement({ attributes }) {
      const props = new Map<string, unknown>()
      for (const attribute of attributes) {
        if (attribute.type !== 'JSXAttribute' || attribute.name.type !== 'JSXIdentifier') continue
        const value = attribute.value
        props.set(attribute.name.name, value?.type === 'Literal' ? value.value : undefined)
      }
      if (props.has('x') || props.has('y')) expect(props.get('name')).toMatch(/\bdecoration\b/i)
      if (props.has('font')) expect(fonts).toContain(props.get('font'))
    },
  }).visit(program)

  const { graph, render } = createDesignEditor()
  useLocalFonts()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 1280, height: 720 })

  const missing = new Set(required)
  function check(node: SceneNode, background: number, optional = false) {
    optional ||= node.name.endsWith('?')
    if (required.includes(node.name)) {
      expect(optional, node.name).toBe(false)
      missing.delete(node.name)
    }

    const fill = node.fills[0]
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      if (fill) background = luminance(fill.color)
      for (const child of graph.getChildren(node.id)) check(child, background, optional)
    } else if (node.type === 'TEXT') {
      expect(fonts, node.name).toContain(node.fontFamily)
      expect(fill?.type, node.name).toBe('SOLID')
      const ink = luminance(fill!.color)
      const contrast = (Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05)
      expect(contrast, node.name).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    } else if (/photo/i.test(node.name)) {
      expect(fill?.type, node.name).toMatch(/^GRADIENT_/)
    }
  }
  check(root, luminance(root.fills[0]!.color))
  expect([...missing], 'Missing required layers').toEqual([])
})
