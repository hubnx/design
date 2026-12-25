// Rule: Logo templates (part 13, set 4) parse as 1000×1000 Design JSX with auto layout,
// allowed OFL fonts from docs/templates.md, resize marks, real copy, AA contrast, and facts kept on resize.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor, REFLOW_FLIP_KEY, type SceneNode } from '../src/engine/index.ts'
import { layOutTemplate, resizeTemplate } from '../src/engine/lay-out-template.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'

export const logoSet4Facts = {
  'hair-salon': ['Brand name', 'Specialty', 'Location', 'Phone'],
  plumbing: ['Brand name', 'Trade', 'Service promise', 'Service area', 'Dispatch phone'],
  'yoga-studio': ['Brand name', 'Category', 'Location'],
  'pet-grooming': ['Brand name', 'Specialty', 'Location and hours'],
  'clothing-brand': ['Brand name', 'Category', 'Origin', 'Established'],
} as const

const templateSource = (name: keyof typeof logoSet4Facts) =>
  readFileSync(new URL(`./logo-${name}.jsx`, import.meta.url), 'utf8')

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const allowedFonts = new Set(
  [...fontTable.matchAll(/^\|\s*([^|]+?)\s*\|/gm)]
    .map((m) => m[1]!.trim())
    .filter((name) => name && name !== 'Family' && !/^-+$/.test(name)),
)

type RGB = { r: number; g: number; b: number }
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const luminance = ({ r, g, b }: RGB) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
const blend = (fg: RGB, bg: RGB, a: number): RGB => ({ r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a) })
const contrast = (a: RGB, b: RGB) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }

async function checkLogo(source: string, factLayers: readonly string[], fonts = allowedFonts) {
  expect(source).not.toMatch(/\b(lorem|ipsum|dolor\s+sit|placeholder|tbd)\b/i)
  for (const [tag] of source.matchAll(/<[A-Z][^>]*\s(?:x|y)\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecor(?:ation)?\b/i)
  }

  const { render } = createDesignEditor()
  useLocalFonts()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])

  const { graph, root, optional, spills } = await layOutTemplate(source)
  expect(root).toMatchObject({ type: 'FRAME', width: 1000, height: 1000 })
  expect(spills).toEqual([])

  let hasResizeMark = optional.size > 0
  const foundFacts = new Set<string>()
  const requiredFacts = new Set<string>(factLayers)

  function check(id: string, bg: RGB | null) {
    const node = graph.getNode(id)!
    if (node.pluginData.some(({ key }) => key === REFLOW_FLIP_KEY)) hasResizeMark = true
    if (id !== root.id && !/\bdecor(?:ation)?\b/i.test(node.name)) {
      expect(node.layoutPositioning, node.name).not.toBe('ABSOLUTE')
    }
    if (requiredFacts.has(node.name)) {
      foundFacts.add(node.name)
      expect(optional.has(node.id), `${node.name} must survive resize`).toBe(false)
    }

    const fills = (node.fills ?? []).filter((f) => f.visible !== false)
    expect(fills.some((f) => f.type === 'IMAGE'), `${node.name} stock image`).toBe(false)
    const topSolid = [...fills].reverse().find((f) => f.type === 'SOLID')
    const effectiveBg =
      node.type === 'FRAME' && topSolid
        ? bg && (topSolid.opacity ?? 1) < 1 ? blend(topSolid.color, bg, topSolid.opacity ?? 1) : topSolid.color
        : bg

    const checkTextStyle = (label: string, fontFamily: string, fontSize: number, styleFills: typeof node.fills | undefined) => {
      expect(fonts.has(fontFamily), `${label}: ${fontFamily}`).toBe(true)
      const visible = (styleFills ?? []).filter((f) => f.visible !== false)
      expect(visible.some((f) => f.type === 'IMAGE'), `${label} stock image`).toBe(false)
      const solid = [...visible].reverse().find((f) => f.type === 'SOLID')
      expect(solid, `${label} fill`).toBeDefined()
      expect(effectiveBg, `${label} bg`).not.toBeNull()
      const fg = blend(solid!.color, effectiveBg!, (solid!.color.a ?? 1) * (solid!.opacity ?? 1) * (node.opacity ?? 1))
      const ratio = contrast(fg, effectiveBg!)
      expect(ratio, `${label} (${fontSize}px): ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(fontSize >= 24 ? 3 : 4.5)
    }

    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
    } else if (/\b(photo|picture|portrait)\b/i.test(node.name)) {
      expect(fills.some((f) => f.type.startsWith('GRADIENT_')), `${node.name} gradient`).toBe(true)
    } else if (node.type === 'TEXT') {
      checkTextStyle(node.name, node.fontFamily, node.fontSize, node.fills)
      for (const { style } of node.styleRuns ?? []) {
        checkTextStyle(`${node.name} span`, style.fontFamily ?? node.fontFamily, style.fontSize ?? node.fontSize, style.fills ?? node.fills)
      }
    }
    for (const childId of node.childIds) check(childId, effectiveBg)
  }

  check(root.id, null)
  expect([...requiredFacts].filter((layer) => !foundFacts.has(layer)), 'Missing fact layers').toEqual([])
  expect(hasResizeMark).toBe(true)
  return { graph, root }
}

function isShown(graph: Awaited<ReturnType<typeof resizeTemplate>>['graph'], id: string) {
  for (let node = graph.getNode(id); node; node = node.parentId ? graph.getNode(node.parentId) : undefined) {
    if (!node.visible) return false
  }
  return true
}

test.each(Object.entries(logoSet4Facts))('logo-%s passes design and fact-survival checks', async (name, factLayers) => {
  await checkLogo(templateSource(name as keyof typeof logoSet4Facts), factLayers)
})

test('plumbing keeps its same-day service promise visible on tight resize while the decorative ribbon drops', async () => {
  const { graph, layers, hidden, spills } = await resizeTemplate(templateSource('plumbing'), { width: 1512, height: 180 })
  expect(spills).toEqual([])
  const promise = [...layers.values()].find((node) => node.type === 'TEXT' && /same-day/i.test(node.text))
  expect(promise).toBeDefined()
  expect(isShown(graph, promise!.id)).toBe(true)
  expect(hidden.some((name) => /tagline|promise/i.test(name))).toBe(false)
  expect(hidden).toContain('Service ribbon?')
})

test('clothing brand uses a side-by-side split composition distinct from plumbing’s 3-band centered plaque', async () => {
  const plumbing = await layOutTemplate(templateSource('plumbing'))
  const clothing = await layOutTemplate(templateSource('clothing-brand'))

  const byType = (layout: Awaited<ReturnType<typeof layOutTemplate>>, pred: (node: SceneNode) => boolean) =>
    layout.graph.flattenTree(layout.root.id).map(({ node }) => node).find(pred)

  // Plumbing is a bordered 3-band card (header, centered lockup, footer).
  const plaque = plumbing.graph.getChildren(plumbing.root.id)[0]!
  expect(plumbing.graph.getChildren(plaque.id)).toHaveLength(3)

  // Clothing brand is a two-panel horizontal split (monogram panel left, flush-left wordmark panel right) with no header/footer bars.
  const split = clothing.graph.getChildren(clothing.root.id)[0]!
  const panels = clothing.graph.getChildren(split.id)
  expect(split.layoutMode).toBe('HORIZONTAL')
  expect(panels).toHaveLength(2)
  expect(panels[0]!.x + panels[0]!.width).toBeLessThanOrEqual(panels[1]!.x + 1)

  const brand = byType(clothing, (node) => node.type === 'TEXT' && node.name === 'Brand name')!
  expect(brand.textAlignHorizontal).toBe('LEFT')
  expect(clothing.graph.closest(brand.id, (node) => node.id === panels[1]!.id)).toBeDefined()
  const monogram = byType(clothing, (node) => node.type === 'VECTOR')!
  expect(clothing.graph.closest(monogram.id, (node) => node.id === panels[0]!.id)).toBeDefined()

  const wide = await resizeTemplate(templateSource('clothing-brand'), 'linkedin.company-cover')
  expect(wide.spills).toEqual([])
  const tall = await resizeTemplate(templateSource('clothing-brand'), 'instagram.story')
  expect(tall.spills).toEqual([])
})

test('font and contrast checks reject inline Span styles with unapproved fonts or low contrast', async () => {
  const source = templateSource('yoga-studio')
  const allowedWithoutInter = new Set([...allowedFonts].filter((font) => font !== 'Inter'))
  const unapprovedSpanFont = source.replace(
    '>SOLSTICE<',
    '>SOL<Span font="Inter">STICE</Span><',
  )
  const invisibleSpanColor = source.replace(
    '>SOLSTICE<',
    '>SOL<Span color="#E6EDE6">STICE</Span><',
  )
  await expect(checkLogo(unapprovedSpanFont, logoSet4Facts['yoga-studio'], allowedWithoutInter)).rejects.toThrow('Brand name span: Inter')
  await expect(checkLogo(invisibleSpanColor, logoSet4Facts['yoga-studio'])).rejects.toThrow('1.00:1')
})
