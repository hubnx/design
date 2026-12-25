// Rules for Instagram post templates (part 7, set 3): valid 1080×1080 JSX, auto layout, allowed OFL fonts,
// gradient picture slots, real words, AA contrast, and actionable facts never marked optional or inside one.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createDesignEditor, REFLOW_FLIP_KEY, type SceneNode } from '../src/engine/index.ts'
import { layOutTemplate, resizeTemplate } from '../src/engine/lay-out-template.ts'
import { useLocalFonts } from '../src/engine/node-fonts.ts'

export const facts: Record<string, readonly string[]> = {
  'recipe-card': ['Dish name', 'Prep time', 'Servings and cost', 'Ingredients', 'Method', 'Recipe link'],
  'workout-of-the-day': [
    'Date', 'Workout title', 'Class times', 'Reps 1', 'Exercise 1', 'Reps 2', 'Exercise 2',
    'Reps 3', 'Exercise 3', 'Reps 4', 'Exercise 4', 'Gym location', 'Coach note',
  ],
  'book-recommendation': ['Book title', 'Author', 'Edition and price', 'Staff note', 'Bookshop', 'Bookshop website'],
  'home-for-sale': ['Price qualifier', 'Price', 'Rooms and size', 'Address', 'Open house', 'Agent'],
  'fundraiser-goal': ['Raised amount', 'Goal target', 'Deadline', 'Cause title', 'Donate URL', 'Match offer'],
}

const rules = readFileSync(new URL('../docs/templates.md', import.meta.url), 'utf8')
const fontTable = rules.split('## The fonts')[1]!.split('\n## ')[0]!
const fonts = new Set([...fontTable.matchAll(/^\| ([^|]+?) \|/gm)].slice(1).map((m) => m[1]!.trim()))
const postSource = (slug: string) => readFileSync(new URL(`./instagram-post-${slug}.jsx`, import.meta.url), 'utf8')

const luminance = ({ r, g, b }: { r: number; g: number; b: number }) => {
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

async function checkPost(source: string, factNames: readonly string[]) {
  expect(source).not.toMatch(/\b(lorem|ipsum|placeholder|tbd)\b/i)
  for (const [tag] of source.matchAll(/<[A-Z]\w*[^>]*\s(?:x|y|left|top)\s*=[^>]*>/g)) {
    expect(tag).toMatch(/name=["'][^"']*\bdecor(?:ation)?\b/i)
  }

  const { render } = createDesignEditor()
  useLocalFonts()
  const results = await render(source)
  expect(results).toHaveLength(1)
  expect(results[0]!.warnings ?? []).toEqual([])
  const { graph, root, optional } = await layOutTemplate(source)
  expect(root).toMatchObject({ type: 'FRAME', width: 1080, height: 1080 })

  let hasMark = optional.size > 0
  const foundFacts = new Map<string, boolean>()

  function check(node: SceneNode, bg?: number) {
    hasMark ||= node.pluginData.some(({ key }) => key === REFLOW_FLIP_KEY)
    if (node !== root && !/\bdecor(?:ation)?\b/i.test(node.name)) {
      expect(node.layoutPositioning, node.name).not.toBe('ABSOLUTE')
    }
    if (factNames.includes(node.name)) foundFacts.set(node.name, optional.has(node.id))
    const fill = node.fills.find((f) => f.visible !== false)
    if (node.type === 'FRAME') {
      expect(['HORIZONTAL', 'VERTICAL'], node.name).toContain(node.layoutMode)
      const nextBg = fill?.type === 'SOLID' ? luminance(fill.color) : bg
      for (const child of graph.getChildren(node.id)) check(child, nextBg)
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
}

test.each(Object.entries(facts))('%s passes JSX, font, layout, contrast and facts checks', async (slug, factNames) => {
  await checkPost(postSource(slug), factNames)
})

test('book recommendation keeps reservation instructions and drops the staff-pick kicker before the cover photo', async () => {
  const { layers, hidden } = await resizeTemplate(postSource('book-recommendation'), { width: 1200, height: 100 })
  const note = [...layers.values()].find((node) => node.type === 'TEXT' && node.text.includes('Reserve a copy'))!
  expect(note.visible).toBe(true)
  expect(hidden).toContain('Pick badge?')
  expect(hidden).toContain('Book cover photo?')
  expect(hidden.indexOf('Pick badge?')).toBeLessThan(hidden.indexOf('Book cover photo?'))
})

test('workout of the day keeps the coach name when space drops optional layers', async () => {
  const { layers, hidden } = await resizeTemplate(postSource('workout-of-the-day'), { width: 1200, height: 60 })
  const coach = [...layers.values()].find((node) => node.type === 'TEXT' && node.text.includes('Coach Sam'))!
  expect(coach.visible).toBe(true)
  expect(hidden).toContain('Scaling note?')
  expect(hidden).toContain('Gym photo?')
})

test('fundraiser goal shrinks the progress bar with the layout and drops it before the main photo', async () => {
  const small = await resizeTemplate(postSource('fundraiser-goal'), { width: 540, height: 540 })
  const smallBar = small.layers.get('Progress bar?') ?? small.layers.get('Progress bar')!
  expect(smallBar.visible).toBe(true)
  expect(smallBar.counterAxisSizing).toBe('HUG')
  expect(smallBar.height).toBeLessThan(18)

  const tight = await resizeTemplate(postSource('fundraiser-goal'), { width: 1200, height: 100 })
  expect(tight.hidden).toContain('Progress bar?')
  expect(tight.hidden).toContain('Community photo?')
  expect(tight.hidden.indexOf('Progress bar?')).toBeLessThan(tight.hidden.indexOf('Community photo?'))
})

test('the fact check rejects an optional ancestor even when the flip mark comes last', async () => {
  const source = postSource('workout-of-the-day').replace('name="Session"', 'name="Session? ⇄"')
  await expect(checkPost(source, ['Date'])).rejects.toThrow(/Date/)
})
