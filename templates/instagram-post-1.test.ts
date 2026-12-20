import { readFileSync } from 'node:fs'
import { babelParse } from 'vue/compiler-sfc'
import { expect, test } from 'vitest'

const posts = ['sale-announcement', 'new-product', 'quote', 'event-date', 'before-and-after']
const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const fonts = Array.from(fontTable.matchAll(/^\| ([^|]+?) \|/gm), match => match[1]).slice(1)

function parseTemplate(source: string) {
  const { body } = babelParse(source, { plugins: ['jsx'] }).program
  const [root] = body
  if (body.length !== 1 || root?.type !== 'ExpressionStatement' || root.expression.type !== 'JSXElement') {
    throw new Error('Expected a single JSX element')
  }
  return root.expression
}

type Layer = ReturnType<typeof parseTemplate>

function attributes(layer: Layer, tag: string) {
  const props: Record<string, string> = {}
  for (const prop of layer.openingElement.attributes) {
    if (prop.type !== 'JSXAttribute' || prop.name.type !== 'JSXIdentifier') throw new Error('Expected a named prop')
    const key = prop.name.name
    const value = prop.value?.type === 'JSXExpressionContainer' ? prop.value.expression : prop.value
    if (value?.type === 'StringLiteral' || value?.type === 'NumericLiteral') props[key] = String(value.value)
    else if (key !== 'fills' || tag !== 'Rectangle') throw new Error(`Expected a literal for ${key}`)
  }
  return props
}

function luminance(hex: string) {
  expect(hex).toMatch(/^#[\da-f]{6}$/i)
  const channel = (start: number) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

function checkLayer(layer: Layer, parent?: { background: string; decorative: boolean }) {
  const { name } = layer.openingElement
  if (name.type !== 'JSXIdentifier') throw new Error('Expected a layer type')
  const tag = name.name
  const props = attributes(layer, tag)
  const label = props.name
  if (!parent) {
    expect(tag).toBe('Frame')
    expect(props).toMatchObject({ w: '1080', h: '1080' })
  }
  const decorative = parent?.decorative || /\bdecoration\b/i.test(label)
  if (!decorative) {
    expect(props, label).not.toHaveProperty('x')
    expect(props, label).not.toHaveProperty('y')
  }
  if (tag === 'Frame') expect(['row', 'col'], label).toContain(props.flex)
  if (tag === 'Text' || 'font' in props) expect(fonts, label).toContain(props.font)
  if (tag === 'Text' && parent) {
    const ink = luminance(props.color)
    const paper = luminance(parent.background)
    const contrast = (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05)
    expect(contrast, label).toBeGreaterThanOrEqual(Number(props.size) >= 24 ? 3 : 4.5)
  }
  // Transparent frames inherit the nearest painted frame's background.
  const background = props.bg ?? parent?.background
  for (const child of layer.children) {
    if (child.type === 'JSXElement') checkLayer(child, { background, decorative })
    else if (child.type !== 'JSXText') throw new Error(`Unexpected content in ${label}`)
  }
}

test.each(posts)('%s is square JSX with auto layout, approved fonts and readable copy', post => {
  const source = readFileSync(new URL(`./instagram-post-${post}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/lorem\s+ipsum/i)
  checkLayer(parseTemplate(source))
})
