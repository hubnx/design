import { readFileSync } from 'node:fs'
import { escapeHtml } from '@hubnx/web-parts/html'
import { createServer } from 'vite'
import { beforeAll, expect, test } from 'vitest'
import config from '../vite.config.ts'
import { parseEditorLaunch } from './editor/route.ts'
import { JOBS, makerName, type Job } from './jobs.ts'
import { jobContent } from './pages/job-content.ts'
import { listTemplates, thumbnailUrl } from './templates/catalogue.ts'

const tips: Record<Job['slug'], string> = {
  'instagram-post': 'caption',
  'youtube-thumbnail': 'video duration',
  flyer: 'date and venue',
  poster: 'across the room',
  banner: 'narrow crop',
  invitation: 'RSVP deadline',
  logo: 'monogram',
  slide: 'audience',
}

const pages: Record<string, string> = {}
const entry = (job: Job) => readFileSync(`${job.slug}/index.html`, 'utf8')

beforeAll(async () => {
  const vite = await createServer({
    configFile: false, plugins: config.plugins,
    server: { middlewareMode: true, watch: null, hmr: false, preTransformRequests: false },
    optimizeDeps: { noDiscovery: true },
  })
  try {
    for (const job of JOBS) {
      pages[job.slug] = await vite.transformIndexHtml(job.path + 'index.html', entry(job))
    }
    pages.about = await vite.transformIndexHtml('/about/index.html', entry(JOBS[0]))
  } finally {
    await vite.close()
  }
})

test('each job has one search intent and its own instructions after the tool', () => {
  const titles = new Set()
  const descriptions = new Set()
  for (const job of JOBS) {
    const { slug, title } = job
    const html = pages[slug]!
    const intent = makerName(job)
    const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1]
    const pageTitle = html.match(/<title>([^<]+)<\/title>/)?.[1]
    expect(pageTitle).toContain(intent)
    expect(description).toContain(intent)
    titles.add(pageTitle)
    descriptions.add(description)
    expect(html.match(/<h1\b/g)).toHaveLength(1)
    expect(html).toContain(`<h1>${intent}</h1>`)
    expect(html).toContain(`<h2>${title} templates</h2>`)
    expect(description).toContain(`${listTemplates(slug).length} templates`)
    expect(html).not.toMatch(/<!--job-|<input|<form|Open editor/)
    const steps = html.match(/<ol>(.*?)<\/ol>/s)![1]!
    expect(html.indexOf(steps)).toBeGreaterThan(html.lastIndexOf('<img'))
    expect(steps.match(/<li>/g)).toHaveLength(3)
    expect(steps).toContain(tips[slug])
    expect(steps).toContain('Download')
  }
  expect(titles.size).toBe(JOBS.length)
  expect(JOBS.slice(0, 3).map(makerName)).toEqual(['Free Instagram post maker', 'Free YouTube thumbnail maker', 'Free flyer maker'])
  expect(descriptions.size).toBe(JOBS.length)
})

test.each(JOBS)('$slug links straight to its sized blank and every matching template in catalogue order', job => {
  const main = pages[job.slug]!.match(/<main\b[^>]*>(.*?)<\/main>/s)![1]!
  expect(main).not.toMatch(/<script|<button|tabindex|aria-(?:selected|current|pressed)/)
  const links = [...main.matchAll(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gs)]
  const launches = links.map(([, href]) => {
    expect(href).toMatch(/^\/editor\/\?/)
    return parseEditorLaunch(new URL(href!, 'https://design.hubnx.com').search)
  })
  expect(launches[0]).toEqual({ kind: 'job', job })
  expect(links[0]![2]).toContain('Start blank')
  expect(links[0]![2]).toContain(`${job.defaultWidth} × ${job.defaultHeight} px`)
  const templates = listTemplates(job.slug)
  expect(launches.slice(1)).toEqual(templates.map(({ id }) => ({ kind: 'template', template: id })))
  expect(new Set(links.map(link => link[1])).size).toBe(links.length)
  expect(main.match(/<img\b/g)).toHaveLength(templates.length)
  for (const [index, { title, width, height, id }] of templates.entries()) {
    const card = links[index + 1]![2]!
    expect(card).toContain(`src="${thumbnailUrl(id)}"`)
    expect(card).toContain('alt=""')
    expect(card).toContain(`width="${width}" height="${height}"`)
    expect(card).toContain(`<span>${escapeHtml(title)}</span>`)
    expect(card).toContain(`<small>${width} × ${height} px</small>`)
  }
})

test('a template name stays text, including HTML and replacement characters', () => {
  const job = JOBS[0]
  const template = { ...listTemplates(job.slug)[0]!, title: 'A & "B" <script> $&' }
  expect(jobContent(entry(job), job, [template])).toContain('A &amp; &quot;B&quot; &lt;script&gt; $&amp;')
})

test('only styles load at runtime and a non-job path leaves even matching placeholders alone', () => {
  expect(readFileSync('src/pages/job-page.ts', 'utf8').trim()).toBe("import './job.css'")
  expect(pages.about).toContain('<!--job-head-->')
  expect(pages.about).toContain('<!--job-content-->')
  expect(pages.about).not.toContain('/src/pages/job.css')
})
