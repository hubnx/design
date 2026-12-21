// Rules for Instagram post templates (part 7, set 3): valid 1080×1080 JSX, auto layout, allowed OFL fonts,
// gradient picture slots, real words, AA contrast, and actionable facts never marked optional or inside one.
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { createDesignEditor, type SceneNode } from '../src/engine/index.ts'

export const facts: Record<string, readonly string[]> = {
  'recipe-card': ['Dish name', 'Prep time', 'Servings and cost', 'Ingredients', 'Method', 'Recipe link'],
  'workout-of-the-day': [
    'Date', 'Workout title', 'Class times', 'Reps 1', 'Exercise 1', 'Reps 2', 'Exercise 2',
    'Reps 3', 'Exercise 3', 'Reps 4', 'Exercise 4', 'Gym location',
  ],
  'book-recommendation': ['Book title', 'Author', 'Edition and price', 'Bookshop', 'Bookshop website'],
  'home-for-sale': ['Price qualifier', 'Price', 'Rooms and size', 'Address', 'Open house', 'Agent'],
  'fundraiser-goal': ['Raised amount', 'Goal target', 'Deadline', 'Cause title', 'Donate URL', 'Match offer'],
}

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const fonts = new Set([...fontTable.matchAll(/^\| ([^|]+?) \|/gm)].slice(1).map((m) => m[1]!.trim()))

beforeAll(() => {
  // Serve self-hosted OFL fonts from disk so createDesignEditor().render() runs offline in Vitest.
  vi.stubGlobal('fetch', async (path: string) => new Response(readFileSync(new URL('../public' + path, import.meta.url))))
})
afterAll(() => { vi.unstubAllGlobals() })

const luminance = ({ r, g, b }: { r: number; g: number; b: number }) => {
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

test.each(Object.entries(facts))('%s passes JSX, font, layout, contrast and facts checks', async (slug, factNames) => {
  const source = readFileSync(new URL(`./instagram-post-${slug}.jsx`, import.meta.url), 'utf8')
  expect(source).not.toMatch(/\b(lorem|ipsum|placeholder|tbd)\b/i)
  for (const [tag] of source.matchAll(/<[A-Z]\w*[^>]*\s(?:x|y|left|top)\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecor(?:ation)?\b/i)
  }

  const { graph, render } = createDesignEditor()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const root = graph.getNode(results[0]!.id)!
  expect(root).toMatchObject({ type: 'FRAME', width: 1080, height: 1080 })

  let hasMark = false
  const foundFacts = new Map<string, boolean>()

  function check(node: SceneNode, bg?: number, inOptional = false) {
    const optionalHere = inOptional || node.name.endsWith('?')
    if (node.name.endsWith('⇄') || node.name.endsWith('?')) hasMark = true
    if (node !== root && !/\bdecor(?:ation)?\b/i.test(node.name)) {
      expect(node.layoutPositioning, node.name).not.toBe('ABSOLUTE')
    }
    const baseName = node.name.replace(/[?⇄]+$/, '')
    if (factNames.includes(baseName)) foundFacts.set(baseName, optionalHere)
    const fill = node.fills.find((f) => f.visible !== false)
    if (node.type === 'FRAME') {
      expect(['HORIZONTAL', 'VERTICAL'], node.name).toContain(node.layoutMode)
      const nextBg = fill?.type === 'SOLID' ? luminance(fill.color) : bg
      for (const child of graph.getChildren(node.id)) check(child, nextBg, optionalHere)
    } else if (node.type === 'TEXT') {
      expect(fonts.has(node.fontFamily), `${node.name}: ${node.fontFamily}`).toBe(true)
      expect(fill?.type, node.name).toBe('SOLID')
      const ink = luminance(fill!.color)
      const ratio = (Math.max(ink, bg!) + 0.05) / (Math.min(ink, bg!) + 0.05)
      expect(ratio, `${node.name} (${node.fontSize}px)`).toBeGreaterThanOrEqual(node.fontSize >= 24 ? 3 : 4.5)
    } else if (/\b(photo|picture)\b/i.test(node.name)) {
      expect(fill?.type, node.name).toMatch(/^GRADIENT_/)
    }
  }

  check(root)
  expect(hasMark).toBe(true)
  for (const name of factNames) {
    expect(foundFacts.has(name), `missing fact layer: ${name}`).toBe(true)
    expect(foundFacts.get(name), `fact layer or ancestor has ?: ${name}`).toBe(false)
  }
})
