import { readFileSync } from 'node:fs'
import { type ESTree, parseSync } from 'vite'
import { expect, test } from 'vitest'

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1].split('\n## ')[0]
const fonts = [...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((row) => row[1])

function luminance(hex: string) {
  expect(hex).toMatch(/^#[0-9a-f]{6}$/i)
  const [red, green, blue] = hex.slice(1).match(/../g)!.map((pair) => {
    const channel = parseInt(pair, 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function contrast(foreground: string, background: string) {
  const a = luminance(foreground)
  const b = luminance(background)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function layerProps({ name, attributes }: ESTree.JSXOpeningElement) {
  if (name.type !== 'JSXIdentifier') throw new Error('Expected a layer name')
  const tag = name.name
  const props = new Map<string, string>()
  for (const attribute of attributes) {
    if (attribute.type !== 'JSXAttribute' || attribute.name.type !== 'JSXIdentifier') throw new Error('Expected a named prop')
    const key = attribute.name.name
    // Only picture shapes use gradient expressions. A fill on a frame or text would override the contrast pair.
    if (key === 'fills' && (tag === 'Rectangle' || tag === 'Ellipse')) continue
    const value = attribute.value?.type === 'JSXExpressionContainer' ? attribute.value.expression : attribute.value
    if (value?.type !== 'Literal') throw new Error(`Expected a literal for ${key}`)
    props.set(key, String(value.value))
  }
  return { tag, props }
}

function checkLayer(element: ESTree.JSXElement, inheritedBackground = '') {
  const { tag, props } = layerProps(element.openingElement)
  const layer = props.get('name')
  if (props.has('x') || props.has('y')) expect(layer).toMatch(/\bdecoration\b/i)
  if (props.has('font') || tag === 'Text') expect(fonts, layer).toContain(props.get('font'))
  if (tag === 'Frame') expect(['row', 'col'], layer).toContain(props.get('flex'))
  const background = tag === 'Frame' ? props.get('bg') ?? inheritedBackground : inheritedBackground
  if (tag === 'Text') {
    const size = Number(props.get('size'))
    expect(size, layer).toBeGreaterThan(0)
    expect(contrast(props.get('color') ?? '', background), layer).toBeGreaterThanOrEqual(size >= 24 ? 3 : 4.5)
  }

  for (const child of element.children) {
    if (child.type === 'JSXElement') checkLayer(child, background)
    else expect(child.type).toBe('JSXText')
  }
}

test.each(['review', 'how-to', 'versus', 'reaction', 'top-10'])('%s uses JSX, approved fonts, auto layout and readable text', (name) => {
  const file = `youtube-thumbnail-${name}.jsx`
  const source = readFileSync(new URL(file, import.meta.url), 'utf8')
  expect(source).not.toMatch(/lorem\s+ipsum/i)
  expect(source).toMatch(/<Text\b/)
  expect(source).toMatch(/name="[^"]*[⇄?]"/)
  const { program, errors } = parseSync(file, source)
  expect(errors).toEqual([])
  expect(program.body).toHaveLength(1)
  const [root] = program.body
  if (root.type !== 'ExpressionStatement' || root.expression.type !== 'JSXElement') throw new Error('Expected one JSX template')
  checkLayer(root.expression)
})
