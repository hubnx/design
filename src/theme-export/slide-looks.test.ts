import { globSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { contrastRatio } from './contrast.ts'
import { slideLooks } from './slide-looks.ts'

test('each slide in the first two template sets has exactly one look', () => {
  // Sets 3–5 and About Me arrived after the ten Write themes were chosen.
  const laterSlides = [
    'agenda', 'chart-with-caption', 'pricing-table', 'questions', 'roadmap',
    'case-study', 'contact', 'key-metrics', 'problem-and-solution', 'process-steps',
    'before-and-after', 'next-steps', 'picture-grid', 'strengths-and-weaknesses', 'testimonial',
    'about-me',
  ].map(name => `slide-${name}.jsx`)
  const sources = globSync('slide-*.jsx', { cwd: 'templates' })
  expect(slideLooks).toHaveLength(10)
  expect(slideLooks.map(look => look.template + '.jsx').concat(laterSlides).sort()).toEqual(sources.sort())
})

test('names and folder slugs are unique', () => {
  expect(new Set(slideLooks.map(look => look.name)).size).toBe(slideLooks.length)
  expect(new Set(slideLooks.map(look => look.slug)).size).toBe(slideLooks.length)
  for (const { slug } of slideLooks) expect(slug).toMatch(/^[a-z0-9-]+$/)
})

test.each(slideLooks)('$name uses colours and at most two families from $template', ({ template, scheme, fonts }) => {
  const source = readFileSync(`templates/${template}.jsx`, 'utf8')
  for (const colour of Object.values(scheme)) {
    expect(colour).toMatch(/^#[0-9a-f]{6}$/)
    expect(source.toLowerCase()).toContain(colour)
  }
  const families = new Set(Object.values(fonts).map(font => font.family))
  expect(families.size).toBeLessThanOrEqual(2)
  for (const family of families) expect(source).toContain(`font="${family}"`)
})

test.each(slideLooks)('$name has at least 4.5:1 contrast on all six pairs', ({ scheme }) => {
  // Use the 32a checker's WCAG calculation now that it is on main.
  for (const [foreground, background] of [
    ['text', 'background'], ['text', 'surface'], ['muted', 'background'],
    ['muted', 'surface'], ['on-accent', 'accent'], ['accent', 'background'],
  ] as const) {
    expect(contrastRatio(scheme[foreground], scheme[background]), `${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5)
  }
})
