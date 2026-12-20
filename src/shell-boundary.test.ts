import { globSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import config from '../vite.config.ts'
import { JOBS } from './jobs.ts'

const jobPages = JOBS.map(({ slug }) => `${slug}/index.html`)
const plainPages = ['index.html', ...jobPages, 'licenses/index.html']

test('Vite builds only the start, editor, licenses and eight job pages', () => {
  const input = config.build!.rolldownOptions!.input!
  const expected = [...plainPages, 'editor/index.html'].map((file) => resolve(file))
  expect(Object.values(input).sort()).toEqual(expected.sort())
})

test('plain pages and their scripts stay free of Vue and OpenPencil', () => {
  for (const file of [...plainPages, ...globSync('src/pages/**/*.ts'), 'src/jobs.ts', 'src/size.ts']) {
    expect(readFileSync(file, 'utf8'), file).not.toMatch(/\bvue\b|@open-pencil|(?:src|\.)\/editor\b|\/engine\b/i)
  }
})

test('each job entry identifies its own job and loads the shared page', () => {
  for (const { slug } of JOBS) {
    const html = readFileSync(`${slug}/index.html`, 'utf8')
    expect(html).toContain(`<meta name="design-job" content="${slug}"`)
    expect(html).toContain('/src/pages/job-page.ts')
  }
})
