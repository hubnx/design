import { readFileSync } from 'node:fs'
import { parseSync, Visitor } from 'vite'
import { expect, test } from 'vitest'
import { createDesignEditor, type SceneNode } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'
import { templateName } from '../src/engine/template-source.ts'

const facts = {
  'cooking-recipe': ['Dish', 'Method and time'],
  unboxing: ['Reveal', 'Product'],
  'budget-challenge': ['Budget', 'Limit', 'Meals'],
  'travel-guide': ['Duration', 'Destination', 'Guide', 'Trip date'],
  'study-with-me': ['Session', 'Study time', 'Break time'],
}

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const fonts = [...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((row) => row[1])

// Auto layout replaces the authored coordinates when the engine renders the JSX.
function checkAttributes(file: string, source: string) {
  const { program, errors } = parseSync(file, source)
  expect(errors).toEqual([])
  new Visitor({
    JSXOpeningElement({ name, attributes }) {
      const props = new Map<string, unknown>()
      for (const attr of attributes) {
        if (attr.type !== 'JSXAttribute' || attr.name.type !== 'JSXIdentifier') continue
        const value = attr.value?.type === 'JSXExpressionContainer' ? attr.value.expression : attr.value
        props.set(attr.name.name, value?.type === 'Literal' ? value.value : undefined)
      }
      if (props.has('x') || props.has('y')) expect(props.get('name')).toMatch(/\bdecoration\b/i)
      if (props.has('font') || (name.type === 'JSXIdentifier' && name.name === 'Text')) {
        expect(fonts).toContain(props.get('font'))
      }
    },
  }).visit(program)
}

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (channel: number) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(Object.entries(facts))('%s has readable text and keeps facts outside optional layers', async (name, required) => {
  const file = `youtube-thumbnail-${name}.jsx`
  const source = readFileSync(new URL(file, import.meta.url), 'utf8')
  expect(source).not.toMatch(/lorem\s+ipsum/i)
  expect(source).toMatch(/name="[^"]*[⇄?]"/)
  checkAttributes(file, source)

  const { graph, render } = createDesignEditor()
  useLocalFonts()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 1280, height: 720 })

  const missing = new Set(required)
  function check(node: SceneNode, background?: number, optional = false) {
    const mayDrop = optional || node.name.endsWith('?')
    const fill = node.fills[0]
    if (fill && (node.type === 'FRAME' || node.type === 'TEXT')) {
      expect(fill, node.name).toMatchObject({ type: 'SOLID', opacity: 1 })
    }
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      const paper = fill ? luminance(fill.color) : background
      for (const child of graph.getChildren(node.id)) check(child, paper, mayDrop)
    } else if (node.type === 'TEXT') {
      const layer = templateName(node.name)
      if (required.includes(layer)) {
        expect(mayDrop, `${layer} or its parent may drop`).toBe(false)
        missing.delete(layer)
      }
      if (background === undefined) throw new Error(`Missing background for ${layer}`)
      const ink = luminance(fill!.color)
      const contrast = (Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05)
      expect(contrast, layer).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    } else if (node.name.includes('photo')) {
      expect(fill?.type, node.name).toMatch(/^GRADIENT_/)
    }
  }
  check(root)
  expect([...missing], 'Missing fact layers').toEqual([])
})
