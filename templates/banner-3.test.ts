import { readFileSync } from 'node:fs'
import { platformSize } from '@hubnx/web-parts/platform-sizes'
import { expect, test } from 'vitest'
import { createDesignEditor, REFLOW_FLIP_KEY, type SceneNode } from '../src/engine/index.ts'
import { layOutTemplate, resizeTemplate } from '../src/engine/lay-out-template.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'

const banners = [
  { name: 'discord-server-banner', width: 960, height: 540, facts: ['Server name', 'Listening party', 'Channel'] },
  { name: 'newsletter-header', width: 1200, height: 400, facts: ['Publication', 'Issue', 'Issue date'] },
  { name: 'crowdfunding-banner', width: 1280, height: 720, facts: ['Project', 'Goal', 'Deadline', 'Pledge'] },
  { name: 'shop-announcement-bar', width: 1440, height: 96, facts: ['Shop name', 'Offer', 'Code'] },
  { name: 'webinar-banner', width: 1200, height: 630, facts: ['Admission', 'Topic', 'Date and time', 'Presenter', 'Sign up'] },
]

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const allowedFonts = new Set([...fontTable.matchAll(/^\| (.+?) \|/gm)].slice(1).map((match) => match[1]!.trim()))

function luminance({ r, g, b }: { r: number; g: number; b: number }) {
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

const bannerSource = (name: string) => readFileSync(new URL(`./banner-${name}.jsx`, import.meta.url), 'utf8')

test.each(['youtube.banner', 'x.header'] as const)('Discord instructions stay inside the %s safe area', async target => {
  const discord = banners.find(banner => banner.name === 'discord-server-banner')!
  const { graph, root, layers, spills } = await resizeTemplate(bannerSource(discord.name), target)
  expect(spills).toEqual([])
  const { safe } = platformSize(target)!
  const origin = graph.getAbsolutePosition(root.id)
  for (const label of discord.facts) {
    const node = layers.get(label)!
    expect(node.visible, label).toBe(true)
    const { x, y } = graph.getAbsolutePosition(node.id)
    expect(x - origin.x, label).toBeGreaterThanOrEqual(safe.x)
    expect(y - origin.y, label).toBeGreaterThanOrEqual(safe.y)
    expect(x - origin.x + node.width, label).toBeLessThanOrEqual(safe.x + safe.width)
    expect(y - origin.y + node.height, label).toBeLessThanOrEqual(safe.y + safe.height)
  }
})

test('the fact check rejects an optional promotion even when the flip mark comes last', async () => {
  const shop = banners.find(banner => banner.name === 'shop-announcement-bar')!
  const source = bannerSource(shop.name).replace('Promotion ⇄', 'Promotion? ⇄')
  await expect(checkBanner(source, shop)).rejects.toThrow('Shop name must survive resize')
})

test.each(banners)('banner-$name renders with readable text and keeps every fact on resize', async banner => {
  await checkBanner(bannerSource(banner.name), banner)
})

async function checkBanner(source: string, { width, height, facts }: typeof banners[number]) {
  expect(source).not.toMatch(/\b(lorem|ipsum|dolor\s+sit|placeholder)\b/i)
  for (const [tag] of source.matchAll(/<[A-Z][^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/\bname=["'][^"']*\bdecor(?:ation)?\b/i)
  }

  const { render } = createDesignEditor()
  useLocalFonts()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const { graph, root, optional } = await layOutTemplate(source)
  expect(root).toMatchObject({ type: 'FRAME', width, height })

  const found = new Set<string>()
  let hasResizeMark = optional.size > 0
  function check(node: SceneNode, background?: number) {
    hasResizeMark ||= node.pluginData.some(({ key }) => key === REFLOW_FLIP_KEY)
    const fill = node.fills.find((paint) => paint.visible !== false)
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      const nextBackground = fill?.type === 'SOLID' ? luminance(fill.color) : background
      for (const child of graph.getChildren(node.id)) check(child, nextBackground)
    } else if (node.type === 'TEXT') {
      const label = node.name
      if (facts.includes(label)) {
        expect(optional.has(node.id), `${label} must survive resize`).toBe(false)
        found.add(label)
      }
      expect(allowedFonts.has(node.fontFamily), `${label}: ${node.fontFamily}`).toBe(true)
      expect(fill?.type, label).toBe('SOLID')
      expect(background, label).toBeDefined()
      const ink = luminance(fill!.color)
      const contrast = (Math.max(ink, background!) + 0.05) / (Math.min(ink, background!) + 0.05)
      expect(contrast, label).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    } else if (/\bphoto\b/i.test(node.name)) {
      expect(fill?.type, node.name).toMatch(/^GRADIENT_/)
    }
  }
  check(root)
  expect(found).toEqual(new Set(facts))
  expect(hasResizeMark).toBe(true)
}
