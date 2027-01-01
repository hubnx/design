import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { escapeHtml } from '@hubnx/web-parts/html'
import { createServer } from 'vite'
import { beforeAll, expect, test, vi } from 'vitest'
import { renderThumbnails } from '../scripts/render-template-thumbnails.ts'
import config, { createTemplateMetadataPlugin } from '../vite.config.ts'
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

function expectPreviewHints(html: string, count: number) {
  const images = html.match(/<img\b[^>]*>/g) ?? []
  expect(images).toHaveLength(count)
  expect(html.match(/fetchpriority="high"/g) ?? []).toHaveLength(count ? 1 : 0)
  for (const [index, image] of images.entries()) {
    if (index === 0) expect(image).toContain('fetchpriority="high"')
    else expect(image).not.toContain('fetchpriority=')
    if (index < 4) {
      expect(image).not.toContain('loading="lazy"')
      expect(image).not.toContain('decoding=')
    } else {
      expect(image).toContain('loading="lazy"')
      expect(image).toContain('decoding="async"')
    }
  }
}

test.each(JOBS)('$slug links straight to its sized blank and every matching template in catalogue order', job => {
  const html = pages[job.slug]!
  expect(html).not.toMatch(/<link\b[^>]*\/thumbnails\//)
  const main = html.match(/<main\b[^>]*>(.*?)<\/main>/s)![1]!
  expect(main).not.toMatch(/<script|<button|tabindex|aria-(?:selected|current|pressed)/)
  const links = [...main.matchAll(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gs)]
  expect(links.pop()![1]).toBe('/app/') // the way to the phone app stands last, after the tool
  const templates = listTemplates(job.slug)
  expect(links.splice(-templates.length).map(link => link[1])).toEqual(templates.map(t => `/${t.id}/`))
  const launches = links.map(([, href]) => {
    expect(href).toMatch(/^\/editor\/\?/)
    return parseEditorLaunch(new URL(href!, 'https://design.hubnx.com').search)
  })
  expect(launches[0]).toEqual({ kind: 'job', job })
  expect(links[0]![1]).toBe(`/editor/?job=${job.slug}`)
  expect(links[0]![2]).toContain('Start blank')
  expect(links[0]![2]).toContain(`${job.defaultWidth} × ${job.defaultHeight} px`)
  expect(launches.slice(1)).toEqual(templates.map(({ id }) => ({ kind: 'template', template: id })))
  expect(new Set(links.map(link => link[1])).size).toBe(links.length)
  expectPreviewHints(main, templates.length)
  for (const [index, { title, width, height, id }] of templates.entries()) {
    expect(links[index + 1]![1]).toBe(`/editor/?template=${encodeURIComponent(id)}`)
    const card = links[index + 1]![2]!
    expect(card.match(/<img\b/g)).toHaveLength(1)
    expect(card).toContain(` src="${thumbnailUrl(id)}"`)
    expect(card).toContain('alt=""')
    expect(card).toContain(`width="${width}" height="${height}"`)
    expect(card).toContain(`<span>${escapeHtml(title)}</span>`)
    expect(card).toContain(`<small>${width} × ${height} px</small>`)
  }
})

test('jobContent prioritises the first available preview and defers images after four', () => {
  const job = JOBS[0]
  const templates = listTemplates(job.slug)
  const html = entry(job)
  for (const count of [1, 0, 4, 5]) {
    expectPreviewHints(jobContent(html, job, templates.slice(0, count)), count)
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

/** Saves a template and waits until its preview is drawn. On a busy computer the server's watcher can start after the first
 *  save, which it then never hears of (12-29: 50 s were not enough): so it is saved again. Only for the first change. */
async function firstEdit(file: string, source: string, drawn: () => void) {
  for (const last of [false, false, true]) {
    writeFileSync(file, source)
    try { return await vi.waitFor(drawn, { timeout: 20_000 }) } catch (error) { if (last) throw error }
  }
}

test('dev server regenerates template previews when a template is edited or added', { timeout: 180_000 }, async ({ onTestFinished }) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'design-dev-thumbs-')))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  const flyerDir = join(root, 'templates/flyer')
  mkdirSync(flyerDir, { recursive: true })
  const existing = join(flyerDir, 'one.jsx')
  const added = join(flyerDir, 'two.jsx')
  const previewOne = join(root, 'public/thumbnails/flyer/one.webp')
  const previewTwo = join(root, 'public/thumbnails/flyer/two.webp')
  const draw = async (source: string) => ({ thumbnail: Buffer.from(source), picture: Buffer.from(source) })
  writeFileSync(existing, '<Frame name="One" w={100} h={100} />')
  await renderThumbnails(root, draw)
  expect(readFileSync(previewOne, 'utf8')).toContain('One')

  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    server: { port: 0, hmr: false },
    optimizeDeps: { noDiscovery: true },
    plugins: [createTemplateMetadataPlugin({ root, refreshThumbnails: (dir) => renderThumbnails(dir, draw) })],
  })
  onTestFinished(() => server.close())
  await server.listen()
  await vi.waitFor(() => expect(server.watcher.getWatched()[flyerDir]).toContain('one.jsx'), { timeout: 20_000 })

  await firstEdit(existing, '<Frame name="One edited" w={100} h={100} />', () => expect(readFileSync(previewOne, 'utf8')).toContain('One edited'))
  writeFileSync(added, '<Frame name="Two" w={100} h={100} />')
  await vi.waitFor(() => expect(readFileSync(previewTwo, 'utf8')).toContain('Two'), { timeout: 50_000 })
})

test('dev server default thumbnail refresh works through Vite’s config runner without injecting a renderer', { timeout: 180_000 }, async ({ onTestFinished }) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'design-dev-default-thumbs-')))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  const flyerDir = join(root, 'templates/flyer')
  mkdirSync(flyerDir, { recursive: true })
  const existing = join(flyerDir, 'one.jsx')
  const added = join(flyerDir, 'two.jsx')
  const previewOne = join(root, 'public/thumbnails/flyer/one.webp')
  const previewTwo = join(root, 'public/thumbnails/flyer/two.webp')
  writeFileSync(existing, '<Frame name="One" w={80} h={80} bg="#ff0000" />')
  await renderThumbnails(root)
  const before = readFileSync(previewOne)
  expect(before.length).toBeGreaterThan(100)

  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  onTestFinished(() => error.mockRestore())

  const server = await createServer({
    root,
    configFile: resolve('vite.config.ts'),
    configLoader: 'runner',
    logLevel: 'silent',
    server: { port: 0, hmr: false },
    optimizeDeps: { noDiscovery: true },
  })
  onTestFinished(() => server.close())
  await server.listen()
  await vi.waitFor(() => expect(server.watcher.getWatched()[flyerDir]).toContain('one.jsx'), { timeout: 20_000 })

  const manifest = join(root, 'node_modules/.cache/design-thumbnails/manifest.json')
  await firstEdit(existing, '<Frame name="One edited" w={80} h={80} bg="#0000ff" />', () => expect(readFileSync(previewOne).equals(before)).toBe(false))
  writeFileSync(added, '<Frame name="Two" w={80} h={80} bg="#00ff00" />')
  await vi.waitFor(() => {
    expect(existsSync(previewTwo)).toBe(true)
    expect(readFileSync(previewTwo).length).toBeGreaterThan(100)
    expect(existsSync(manifest) && JSON.parse(readFileSync(manifest, 'utf8'))['flyer/two']).toBeTruthy()
  }, { timeout: 50_000 })
  expect(error).not.toHaveBeenCalled()
})
