import { globSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { templateTree } from '../engine/template-tree.ts'
import { JOBS, getJob } from '../jobs.ts'
import { listTemplates, getTemplate, thumbnailUrl } from './catalogue.ts'
import { templatePath } from './paths.ts'
import { parseTemplateMeta } from './parse-meta.ts'

test('every template has a unique id, a job and its own lazy tree and preview', async () => {
  const files = globSync('**/*.jsx', { cwd: 'templates' })
  const templates = listTemplates()
  expect(templates).toHaveLength(files.length)
  expect(new Set(templates.map(({ id }) => id)).size).toBe(files.length)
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

test('job folders, prefixed filenames and Gate 0 links share one id convention', () => {
  expect(templatePath('instagram-post/new-product.jsx')).toEqual({ id: 'instagram-post/new-product', job: 'instagram-post' })
  expect(templatePath('instagram-post-new-product.jsx')).toEqual(templatePath('instagram-post/new-product.jsx'))
  for (const id of ['flyer/bake-sale-flyer', 'instagram-post/webinar-post', 'youtube-thumbnail/video-thumbnail']) {
    expect(getTemplate(id)?.id).toBe(id)
  }
})
