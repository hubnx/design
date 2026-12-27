import { globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runnerImport } from 'vite'
import { expect, test, vi } from 'vitest'
import { createTemplateMetadataPlugin, templateTrees } from '../../vite.config.ts'
import { templateTree } from '../engine/template-tree.ts'
import { JOBS, getJob } from '../jobs.ts'
import { listTemplates, getTemplate, thumbnailUrl } from './catalogue.ts'
import { OPENS_WITH, UNLISTED } from './gallery.ts'
import { templatePath } from './paths.ts'
import { parseTemplateMeta } from './parse-meta.ts'

test('every template has a unique id, a job and its own lazy tree and preview', async () => {
  const files = globSync('**/*.jsx', { cwd: 'templates' })
  const templates = listTemplates()
  expect([...templates.map(({ id }) => id), ...UNLISTED].sort()).toEqual(files.map((file) => templatePath(file).id).sort())
  for (const file of files) {
    const { id, job } = templatePath(file)
    const template = getTemplate(id)!
    expect(getJob(job)).toBeDefined()
    expect(id).toMatch(new RegExp(`^${job}/[a-z0-9-]+$`))
    const source = readFileSync('templates/' + file, 'utf8')
    expect(template).toMatchObject({ job, ...parseTemplateMeta(source) })
    expect(await template.loadTree()).toEqual(templateTree(source))
    expect(thumbnailUrl(id)).toBe(`/thumbnails/${id}.webp`)
  }
  for (const { slug } of JOBS) expect(listTemplates(slug)).toEqual(templates.filter((item) => item.job === slug))
  expect(getTemplate('flyer/missing')).toBeUndefined()
}, 60_000) // reads all 78 templates: past 20 s beside the whole suite at load 22 (12-20)

test('each gallery opens with its six chosen templates, and an unlisted one still opens by its link', () => {
  for (const { slug } of JOBS) {
    const opening = OPENS_WITH[slug].map((name) => `${slug}/${name}`)
    expect(opening).toHaveLength(6)
    expect(listTemplates(slug).slice(0, 6).map(({ id }) => id)).toEqual(opening)
  }
  for (const id of UNLISTED) expect(getTemplate(id)?.id).toBe(id)
})

test('job folders, prefixed filenames and Gate 0 links share one id convention', () => {
  expect(templatePath('instagram-post/new-product.jsx')).toEqual({ id: 'instagram-post/new-product', job: 'instagram-post' })
  expect(templatePath('instagram-post-new-product.jsx')).toEqual(templatePath('instagram-post/new-product.jsx'))
  for (const id of ['flyer/bake-sale-flyer', 'instagram-post/webinar-post', 'youtube-thumbnail/video-thumbnail']) {
    expect(getTemplate(id)?.id).toBe(id)
  }
})

test('a malformed template is skipped with a warning naming the file and the catalogue still loads', async ({ onTestFinished }) => {
  const root = mkdtempSync(join(tmpdir(), 'design-meta-'))
  onTestFinished(() => rmSync(root, { recursive: true }))
  mkdirSync(join(root, 'templates/flyer'), { recursive: true })
  writeFileSync(join(root, 'templates/flyer/good.jsx'), '<Frame name="Good" w={400} h={500} />')
  writeFileSync(join(root, 'templates/flyer/broken.jsx'), '<Frame name="Broken" w={400} />')
  const plugin = createTemplateMetadataPlugin({ root })
  const addWatchFile = vi.fn()
  const warn = vi.fn()
  const load = plugin.load as (this: { addWatchFile: typeof addWatchFile; warn: typeof warn }, id: string) => string
  const code = load.call({ addWatchFile, warn }, '\0virtual:template-meta')
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('templates/flyer/broken.jsx'))
  const parsed = JSON.parse(code.replace(/^export default /, ''))
  expect(parsed).toEqual({ '/templates/flyer/good.jsx': { title: 'Good', width: 400, height: 500 } })
  expect(addWatchFile).toHaveBeenCalledTimes(2)

  // A skipped entry in virtual:template-meta must not break catalogue loading.
  const skippedPath = '/templates/flyer-bake-sale.jsx'
  const partial = await runnerImport<typeof import('./catalogue.ts')>('./src/templates/catalogue.ts', {
    plugins: [{
      name: 'partial-meta',
      resolveId: (id) => (id === 'virtual:template-meta' ? '\0' + id : undefined),
      load: (id) => (id === '\0virtual:template-meta'
        ? `export default ${JSON.stringify({ '/templates/flyer-yard-sale.jsx': { title: 'Yard sale', width: 816, height: 1056 } })}`
        : undefined),
    }, templateTrees],
  })
  expect(partial.module.listTemplates().map((item) => item.id)).toEqual(['flyer/yard-sale'])
  expect(partial.module.getTemplate(templatePath(skippedPath.slice('/templates/'.length)).id)).toBeUndefined()
})
