import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { resizeTemplate, wordWidth } from '../src/engine/lay-out-template.ts'

const poster = (name: string) => readFileSync(new URL(`./poster-${name}.jsx`, import.meta.url), 'utf8')
const landscape = 'instagram.post-landscape'

test.each([
  ['comedy-show', ['Show', 'Showtime', 'Club', 'Address']],
  ['trivia-night', ['Event']],
  ['workshop-series', ['Series']],
] as const)('%s keeps words intact inside the Instagram landscape safe area', async (name, labels) => {
  const { layers, spills } = await resizeTemplate(poster(name), landscape)
  expect(spills).toEqual([])
  for (const label of labels) {
    const node = layers.get(label)!
    for (const text of node.text.split(/\s+/)) {
      expect.soft(wordWidth(node, text), `${label} · ${text}`).toBeLessThanOrEqual(node.width + 1)
    }
  }
})

test('the volunteer photo has room beside the health fair title', async () => {
  const { layers, spills } = await resizeTemplate(poster('health-fair'), landscape)
  const photo = layers.get('Volunteer photo?')!
  expect(spills).toEqual([])
  expect(photo.visible).toBe(true)
  expect(photo.width).toBeGreaterThan(photo.height / 3)
})

test('a longer book fair title can take the space of both dropped photos', async () => {
  const source = poster('book-fair').replace('>Book Fair<', '>Elm Street Library Annual Spring Community Book Fair and Book Swap<')
  const { layers, spills } = await resizeTemplate(source, 'linkedin.company-cover')
  expect(spills).toEqual([])
  const book = layers.get('Open book?')!
  expect(book.visible).toBe(false)
  expect(layers.get('Title page')!.width).toBeGreaterThan(book.width)
})
