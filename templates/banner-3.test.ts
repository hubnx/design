import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor, type SceneNode } from '../src/engine/index.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'
import { templateName } from '../src/engine/template-source.ts'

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

test.each(banners)('banner-$name renders with readable text and keeps every fact on resize', async ({ name, width, height, facts }) => {
  const source = readFileSync(new URL(`./banner-${name}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum|dolor\s+sit|placeholder)\b/i)
  for (const [tag] of source.matchAll(/<[A-Z][^>]*\s[xy]\s*=[^>]*>/g)) {
    expect(tag).toMatch(/\bname=["'][^"']*\bdecor(?:ation)?\b/i)
  }

  const { graph, render } = createDesignEditor()
  useLocalFonts()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width, height })

  const found = new Set<string>()
  let hasResizeMark = false
  function check(node: SceneNode, background?: number, optionalParent?: string) {
    const optional = node.name.endsWith('?') ? node.name : optionalParent
    if (optional || node.name.endsWith('⇄')) hasResizeMark = true
    const fill = node.fills.find((paint) => paint.visible !== false)
    if (node.type === 'FRAME') {
      expect(node.layoutMode, node.name).not.toBe('NONE')
      const nextBackground = fill?.type === 'SOLID' ? luminance(fill.color) : background
      for (const child of graph.getChildren(node.id)) check(child, nextBackground, optional)
    } else if (node.type === 'TEXT') {
      const label = templateName(node.name)
      if (facts.includes(label)) {
        expect(optional, `${label} would drop with ${optional}`).toBeUndefined()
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
})
