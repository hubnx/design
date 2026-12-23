import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { templateTree, type TemplateTree } from '../src/engine/template-tree.ts'
import { renderRoots } from '../src/engine/templates.ts'
import { createDesignEditor } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'

const facts = {
  'comedy-show': ['Show', 'Headliner', 'Showtime', 'Club', 'Address', 'Price', 'Entry'],
  'workshop-series': [
    'Series', 'Hours', 'First date', 'Design', 'Second date', 'Carving', 'Third date', 'Printing',
    'Studio', 'Fee', 'Registration',
  ],
  'book-fair': ['Library', 'Event', 'Hours', 'Location', 'Admission'],
  'health-fair': ['Event', 'Entry', 'Hours', 'Venue', 'Address'],
  'trivia-night': ['Event', 'Start time', 'Location', 'Cost', 'Sign up'],
}

const decoration = /\bdecoration\b/i
const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const allowedFonts = new Set([...fontTable.matchAll(/^\| ([^|]+) \|/gm)].map(match => match[1]).filter(name => name !== 'Family'))

type RGB = { r: number; g: number; b: number }
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const luminance = ({ r, g, b }: RGB) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
const blend = (fg: RGB, bg: RGB, alpha: number): RGB => ({
  r: fg.r * alpha + bg.r * (1 - alpha),
  g: fg.g * alpha + bg.g * (1 - alpha),
  b: fg.b * alpha + bg.b * (1 - alpha),
})

function contrast(a: RGB, b: RGB) {
  const first = luminance(a)
  const second = luminance(b)
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

test.each(Object.entries(facts))('poster-%s.jsx follows template rules and keeps every fact', async (name, required) => {
  const source = readFileSync(new URL(`./poster-${name}.jsx`, import.meta.url), 'utf8')
  await checkPoster(source, required)
})

async function checkPoster(source: string, required: string[]) {
  expect(source).not.toMatch(/\b(lorem|ipsum|placeholder|tbd)\b/i)
  const tree = templateTree(source)
  // Auto layout can overwrite authored coordinates, including zero.
  function checkPosition({ props, children }: TemplateTree) {
    if ('x' in props || 'y' in props) expect(props.name, String(props.name)).toMatch(decoration)
    for (const child of children) if (typeof child !== 'string') checkPosition(child)
  }
  checkPosition(tree)

  const { graph, page } = createDesignEditor()
  useLocalFonts()
  const roots = await renderRoots(graph, tree, { parentId: page.id })
  expect(roots).toHaveLength(1)
  expect(roots[0]!.warnings ?? []).toEqual([])
  const root = graph.getNode(roots[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 1056, height: 1632 })

  const kept = new Set<string>()
  let hasResizeMark = false
  function visit(id: string, background: RGB, composite: (color: RGB) => RGB, optional = false) {
    const node = graph.getNode(id)!
    optional ||= node.name.endsWith('?')
    hasResizeMark ||= optional || node.name.endsWith('⇄')
    if (!decoration.test(node.name)) expect(node.layoutPositioning, node.name).not.toBe('ABSOLUTE')
    expect(node.fills.some(fill => fill.type === 'IMAGE'), node.name).toBe(false)

    // Paint from bottom to top, then apply each frame's opacity to its contents as a group.
    let color = background
    for (const fill of node.fills) {
      if (fill.visible && fill.type === 'SOLID') color = blend(fill.color, color, fill.color.a * fill.opacity)
    }
    const onPage = (ink: RGB) => composite(blend(ink, background, node.opacity))
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
    } else if (node.type === 'TEXT') {
      if (!optional) kept.add(node.name)
      expect(allowedFonts, node.name).toContain(node.fontFamily)
      expect(contrast(onPage(color), composite(background)), node.name).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    } else if (/photo/i.test(node.name)) {
      expect(node.fills.some(fill => fill.visible && fill.type.startsWith('GRADIENT_')), node.name).toBe(true)
    }
    for (const child of node.childIds) visit(child, color, onPage, optional)
  }

  expect(root.fills.some(fill => fill.visible && fill.type === 'SOLID')).toBe(true)
  visit(root.id, { r: 1, g: 1, b: 1 }, color => color)
  expect(hasResizeMark).toBe(true)
  for (const fact of required) expect(kept, `${fact} missing or optional`).toContain(fact)
}

test.each([
  ['x after a quoted >', '<Text name="Headline >" x={0} color="#000000">Show</Text>'],
  ['y after a quoted >', '<Text name="Headline >" y={0} color="#000000">Show</Text>'],
  ['absolute positioning', '<Text name="Headline" position="absolute" color="#000000">Show</Text>'],
  ['stacked fills', '<Text name="Headline" fills={["#000000", "#FFFFFF"]}>Show</Text>'],
  ['text alpha', '<Text name="Headline" size={32} color="#00000080">Show</Text>'],
  ['ancestor opacity', '<Frame flex="col" opacity={0.1}><Text name="Headline" color="#000000">Show</Text></Frame>'],
  ['an image on a non-photo layer', `<Rectangle name="Artwork" fills={[
    { type: "IMAGE", imageHash: "stock", visible: true, opacity: 1, color: { r: 0, g: 0, b: 0, a: 1 } }
  ]} />`],
])('poster checks reject %s', async (_, child) => {
  const source = `<Frame name="Poster ⇄" flex="col" w={1056} h={1632} bg="#FFFFFF">${child}</Frame>`
  await expect(checkPoster(source, [])).rejects.toThrow(/Headline|Artwork/)
})
