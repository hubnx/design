import { globSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { expect, test, vi } from 'vitest'
import config from '../vite.config.ts'
import { JOBS } from './jobs.ts'

const jobPages = JOBS.map(({ slug }) => `${slug}/index.html`)
const plainPages = ['index.html', 'open-figma-file/index.html', 'template/index.html', ...jobPages, 'about/index.html', 'app/index.html', 'privacy/index.html', 'terms/index.html', 'licenses/index.html', 'feedback/index.html', '404.html']

test('Vite starts from only the start, file opener, editor, template shell, six information pages, eight job pages and the one for a wrong address', () => {
  const input = config.build!.rolldownOptions!.input!
  const expected = [...plainPages, 'editor/index.html'].map((file) => resolve(file))
  expect(Object.values(input).sort()).toEqual(expected.sort())
})

const editorCode = /\bvue\b|@open-pencil|(?:src|\.)\/editor\b|\/engine\b/i

test('the boundary catches directory imports as well as files', () => {
  expect("import { createDesignEditor } from '../engine'").toMatch(editorCode)
})

test('plain pages and their scripts stay free of Vue and OpenPencil', () => {
  for (const file of [
    ...plainPages,
    ...globSync('src/pages/**/*.ts'),
    'src/jobs.ts',
    'src/size.ts',
    'src/open-formats.ts',
    'src/pending-file.ts',
    'src/storage/browser-store.ts',
    'src/storage/design-store.ts',
    'src/storage/file-store.ts',
  ]) {
    expect(readFileSync(file, 'utf8'), file).not.toMatch(editorCode)
  }
})

test('the dev server isolates only the editor, including requests without a trailing slash', () => {
  const pages = (config.plugins as Plugin[]).find(plugin => plugin.name === 'design-pages')!
  type Middleware = (req: { url: string }, res: { setHeader(name: string, value: string): void }, next: () => void) => void
  const use = vi.fn<(middleware: Middleware) => void>()
  const server = { middlewares: { use } }
  const configure = pages.configureServer as unknown as (stub: typeof server) => void
  configure(server)
  const middleware = use.mock.calls[0]![0]
  const isolation = {
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
  }
  function headers(url: string) {
    const setHeader = vi.fn()
    const next = vi.fn()
    middleware({ url }, { setHeader }, next)
    expect(next).toHaveBeenCalledOnce()
    return Object.fromEntries(setHeader.mock.calls)
  }
  for (const url of ['/editor?job=flyer', '/editor/', '/editor/index.html']) {
    expect(headers(url), url).toEqual(isolation)
  }
  for (const url of ['/editorial/', ...plainPages.map(file => '/' + file.replace('index.html', ''))]) {
    expect(headers(url), url).toEqual({})
  }
})

test('each job entry identifies its own job and loads the shared page', () => {
  for (const { slug } of JOBS) {
    const html = readFileSync(`${slug}/index.html`, 'utf8')
    expect(html).toContain(`<meta name="design-job" content="${slug}"`)
    expect(html).toContain('/src/pages/job-page.ts')
  }
})
