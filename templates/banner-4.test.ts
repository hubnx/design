import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor, REFLOW_FLIP_KEY, type SceneNode } from '../src/engine/index.ts'
import { layOutTemplate, resizeTemplate } from '../src/engine/lay-out-template.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'

const banners = [
  { name: 'pinterest-profile-cover', width: 800, height: 450, facts: ['Gardener', 'Handle'] },
  { name: 'blog-header', width: 1200, height: 630, facts: ['Blog name', 'Article title', 'Byline'] },
  { name: 'podcast-banner', width: 1600, height: 900, facts: ['Show title', 'Host', 'Listen'] },
  { name: 'company-careers-page', width: 1440, height: 480, facts: ['Company', 'Job title', 'Location and pay', 'Apply'] },
  { name: 'web-ad-leaderboard', width: 728, height: 90, facts: ['Pool name', 'Swim price', 'Hours', 'Book'] },
]

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const allowedFonts = new Set([...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((m) => m[1]!.trim()))

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

const bannerSource = (name: string) => readFileSync(new URL(`./banner-${name}.jsx`, import.meta.url), 'utf8')

test('the blog header drops the rule before the main photo at 1200×60', async () => {
  const { hidden, spills } = await resizeTemplate(bannerSource('blog-header'), { width: 1200, height: 60 })
  expect(hidden).toEqual(['Rule?', 'Sound of Mull photo?'])
  expect(spills).toEqual([])
})

test('the fact check rejects an optional vacancy even when the flip mark comes last', async () => {
  const careers = banners.find(banner => banner.name === 'company-careers-page')!
  const source = bannerSource(careers.name).replace('Vacancy ⇄', 'Vacancy? ⇄')
  await expect(checkBanner(source, careers)).rejects.toThrow('Company must survive resize')
})

test.each(banners)('$name renders with readable text and keeps every fact on resize', async banner => {
  await checkBanner(bannerSource(banner.name), banner)
})

async function checkBanner(source: string, { width, height, facts }: typeof banners[number]) {
  expect(source).not.toMatch(/\b(lorem|ipsum|dolor\s+sit|placeholder)\b/i)
  for (const [tag] of source.matchAll(/<[A-Z][^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecoration\b/i)
  }

  const { render } = createDesignEditor()
  useLocalFonts()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const { graph, root, optional } = await layOutTemplate(source)
  expect(root).toMatchObject({ type: 'FRAME', width, height })

  const missing = new Set(facts)
  let hasResizeMark = optional.size > 0
  function check(node: SceneNode, background?: number) {
    hasResizeMark ||= node.pluginData.some(({ key }) => key === REFLOW_FLIP_KEY)
    const fill = node.fills.find((paint) => paint.visible !== false)
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      if (fill?.type === 'SOLID') background = luminance(fill.color)
    } else if (node.type === 'TEXT') {
      const layer = node.name
      if (facts.includes(layer)) {
        expect(optional.has(node.id), `${layer} must survive resize`).toBe(false)
        missing.delete(layer)
      }
      expect(allowedFonts.has(node.fontFamily), node.fontFamily).toBe(true)
      expect(fill?.type, node.name).toBe('SOLID')
      expect(background, node.name).toBeDefined()
      const ink = luminance(fill!.color)
      const ratio = (Math.max(ink, background!) + 0.05) / (Math.min(ink, background!) + 0.05)
      expect(ratio, node.name).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    } else if (/\bphoto\b/i.test(node.name)) {
      expect(fill?.type, node.name).toMatch(/^GRADIENT_/)
    }
    for (const child of graph.getChildren(node.id)) check(child, background)
  }

  check(root)
  expect([...missing], 'Missing fact layers').toEqual([])
  expect(hasResizeMark).toBe(true)
}
