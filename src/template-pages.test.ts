import { execFileSync } from 'node:child_process'
import { existsSync, globSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { get, type IncomingMessage } from 'node:http'
import { text } from 'node:stream/consumers'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { escapeHtml } from '@hubnx/web-parts/html'
import { build, createServer } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { imageSize } from './engine/template-source.ts'
import { JOBS } from './jobs.ts'
import { steps } from './pages/job-content.ts'
import { SITE_URL } from './pages/seo.ts'
import { templateContent } from './pages/template-content.ts'
import { listTemplates } from './templates/catalogue.ts'
import { UNLISTED } from './templates/gallery.ts'

const outDir = mkdtempSync(join(tmpdir(), 'design-site-'))
const page = (id: string) => readFileSync(join(outDir, id, 'index.html'), 'utf8')
const templates = JOBS.flatMap(job => listTemplates(job.slug))
afterAll(() => rmSync(outDir, { recursive: true }))
beforeAll(async () => {
  execFileSync(process.execPath, ['scripts/render-template-thumbnails.ts'], { timeout: 300_000 })
  await build({ configLoader: 'runner', logLevel: 'error', build: { outDir, minify: false, reportCompressedSize: false } })
}, 480_000)

test('one built page and distinct search result for each listed template, with the real preview dimensions', () => {
  const pages = globSync('*/*/index.html', { cwd: outDir })
  expect(pages.sort()).toEqual(listTemplates().map(t => `${t.id}/index.html`).sort())
  for (const id of ['template', ...UNLISTED]) expect(existsSync(join(outDir, id, 'index.html'))).toBe(false)
  const titles = new Set()
  for (const { id, width, height } of templates) {
    const html = page(id)
    expect(html.match(/<h1\b/g), id).toHaveLength(1)
    const heading = html.match(/<h1>(.*?)<\/h1>/)![1]!
    const branded = heading + ' · hubnx Design'
    const title = branded.replaceAll('&#39;', "'").length <= 60 ? branded : heading
    expect(html.match(/<title>.*?<\/title>/g), id).toEqual([`<title>${title}</title>`])
    expect(title.replaceAll('&#39;', "'").length).toBeLessThanOrEqual(60)
    titles.add(title)
    expect(html.match(/<link rel="canonical"[^>]+>/g)).toEqual([`<link rel="canonical" href="${SITE_URL}/${id}/">`])
    const descriptions = Array.from(html.matchAll(/name="description" content="([^"]+)"/g), m => m[1]!)
    expect(descriptions).toHaveLength(1)
    expect(descriptions[0]!.length).toBeLessThanOrEqual(160)
    const sizeText = html.match(/The PDF comes out at ([\d. ×]+ inches)/)?.[1] ?? `${width} × ${height} px`
    expect(descriptions[0]).toBe(`${heading}, ${sizeText}. Change the words in your browser, then download it. No account, no watermark.`)
    const url = `/template-pictures/${id}.jpg`
    const jpg = readFileSync(join(outDir, url))
    expect(jpg.readUInt16BE(0)).toBe(0xffd8)
    const size = imageSize(jpg)!
    expect(Math.max(size.width, size.height), id).toBe(Math.min(1200, 2 * Math.max(width, height)))
    expect(html).toContain(`property="og:image" content="${SITE_URL + url}"`)
    expect(html).toContain(`property="og:image:width" content="${size.width}"`)
    expect(html).toContain(`property="og:image:height" content="${size.height}"`)
    const edit = html.match(/<a class="edit-template"[^>]*>.*?<\/a>/s)![0]
    expect(edit).toContain(`href="/editor/?template=${encodeURIComponent(id)}"`)
    expect(edit).toContain('Edit this template')
    expect(edit).toContain(`src="${url}" width="${size.width}" height="${size.height}"`)
    expect(edit).toContain('fetchpriority="high"')
  }
  expect(titles.size).toBe(templates.length)
})

test.each([
  ['flyer/lost-pet', 'lost pet flyer'],
  ['flyer/cleaning-service', 'house cleaning flyer'],
  ['instagram-post/were-hiring', "we're hiring Instagram post"],
  ['youtube-thumbnail/diy-project', 'DIY project YouTube thumbnail'],
  ['youtube-thumbnail/top-10', 'top 10 YouTube thumbnail'],
  ['banner/etsy-shop-banner', 'Etsy shop banner'],
  ['banner/x-header', 'X header'],
  ['banner/blog-header', 'blog header'],
  ['invitation/save-the-date', 'save the date'],
  ['poster/science-fair', 'science fair poster'],
])('%s uses its own title in a sentence and on the image', (id, label) => {
  const html = page(id)
  expect(html).toContain(`<h1>Free ${escapeHtml(label)} template</h1>`)
  expect(html).toContain(`alt="${escapeHtml(label[0]!.toUpperCase() + label.slice(1))} template"`)
})

test('paper dimensions come from the design, with a paper name only for US Letter', () => {
  expect(page('flyer/lost-pet')).toContain('816 × 1056 px. The PDF comes out at 8.5 × 11 inches (US Letter paper).')
  expect(page('poster/science-fair')).toContain('1056 × 1632 px. The PDF comes out at 11 × 17 inches.</p>')
  expect(page('invitation/save-the-date')).toContain('480 × 672 px. The PDF comes out at 5 × 7 inches.</p>')
  expect(page('logo/monogram')).toContain('1000 × 1000 px.</p>')
  expect(page('logo/monogram')).not.toContain('inches')
})

test('samples follow the text layers, skipping symbols and numbers, stopping at eight and omitting a lone line', () => {
  const science = page('poster/science-fair').match(/<ul>(.*?)<\/ul>/s)![1]!
  expect(science.match(/<li>/g)).toHaveLength(8)
  expect(science).toContain('<li>Doors open &amp; booths</li><li>Meet student teams across 75 exhibits</li><li>11:30 AM · ARENA</li>')
  expect(page('slide/three-points')).toContain('<li>How our book swap works</li><li>Bring a book</li>')
  const gallery = listTemplates('flyer')
  const shell = readFileSync('template/index.html', 'utf8')
  const withTexts = (texts: string[]) => templateContent(shell, gallery[0]!, gallery, texts, gallery[0]!)
  expect(withTexts(['One', 'Two'])).toContain('What it says now')
  expect(withTexts(['★', '1', 'One', '→'])).not.toContain('What it says now')
})

test('the two breadcrumbs and the licensed picture are the only structured data', () => {
  for (const { id, job } of templates) {
    const scripts = [...page(id).matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
    expect(scripts).toHaveLength(1)
    expect(JSON.parse(scripts[0]![1]!)).toEqual({ '@context': 'https://schema.org', '@graph': [
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'hubnx Design', item: SITE_URL + '/' },
        { '@type': 'ListItem', position: 2, name: JOBS.find(j => j.slug === job)!.title + ' templates', item: `${SITE_URL}/${job}/` },
      ] },
      { '@type': 'ImageObject', contentUrl: `${SITE_URL}/template-pictures/${id}.jpg`, acquireLicensePage: `${SITE_URL}/${id}/`,
        license: 'https://creativecommons.org/publicdomain/zero/1.0/', creditText: 'hubnx Design',
        creator: { '@type': 'Organization', name: 'Hub Nexus' } },
    ] })
  }
})

test('the image sitemap contains just the listed pages and their JPGs in gallery order', () => {
  const result = execFileSync('python3', ['-I', '-c', `
import json, xml.etree.ElementTree as ET
root = ET.parse('templates.xml').getroot()
def entry(url):
    loc, image = url
    picture, = image
    return [url.tag, loc.tag, loc.text, image.tag, picture.tag, picture.text]
print(json.dumps([root.tag, list(map(entry, root))]))
`], { cwd: outDir, encoding: 'utf8' })
  const ns = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
  const image = '{http://www.google.com/schemas/sitemap-image/1.1}'
  expect(JSON.parse(result)).toEqual([ns + 'urlset', templates.map(({ id }) => [
    ns + 'url', ns + 'loc', `${SITE_URL}/${id}/`, image + 'image', image + 'loc', `${SITE_URL}/template-pictures/${id}.jpg`,
  ])])
})

test('every job lists its pages, each linking to the next six in order, with no broken local links', () => {
  const files = new Set(globSync('**/*', { cwd: outDir }))
  for (const job of JOBS) {
    const gallery = listTemplates(job.slug)
    const html = page(job.slug)
    expect(html).toContain(`<h2>${job.title} templates by name</h2>`)
    const list = html.match(/<section class="by-name">(.*?)<\/section>/s)![1]!
    expect(html.indexOf(list)).toBeGreaterThan(html.lastIndexOf('</table>'))
    expect([...list.matchAll(/href="([^"]+)"/g)].map(m => m[1])).toEqual(gallery.map(t => `/${t.id}/`))
    for (const [index, { id }] of gallery.entries()) {
      const detail = page(id)
      expect(detail).toContain(`<a class="all" href="${job.path}">All ${gallery.length} `)
      expect(detail).toContain('class="app-line"')
      const cards = [...detail.matchAll(/class="design-card" href="([^"]+)"/g)].map(m => m[1])
      expect(cards).toEqual(gallery.concat(gallery).slice(index + 1, index + 7).map(t => `/${t.id}/`))
      for (const step of steps[job.slug].slice(1)) expect(detail).toContain(`<li>${escapeHtml(step)}</li>`)
      for (const [, link] of detail.matchAll(/(?:href|src)="([^"]+)"/g)) {
        const url = new URL(link!, `${SITE_URL}/${id}/`)
        expect(url.origin).toBe(SITE_URL)
        const file = url.pathname.slice(1) + (url.pathname.endsWith('/') ? 'index.html' : '')
        expect(files.has(file), id + ' → ' + link).toBe(true)
      }
    }
  }
})

test('dev serves listed pages with the site shell and leaves old editor-only names out', async () => {
  const server = await createServer({ configLoader: 'runner', logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, preTransformRequests: false }, optimizeDeps: { noDiscovery: true } })
  try {
    await server.listen()
    const request = (id: string) => new Promise<IncomingMessage>((resolve, reject) => {
      get(server.resolvedUrls!.local[0] + id + '/', { agent: false, signal: AbortSignal.timeout(10_000) }, resolve).on('error', reject)
    })
    const html = await text(await request('flyer/lost-pet'))
    expect(html).toContain('<h1>Free lost pet flyer template</h1>')
    expect(html).toContain('<footer>')
    for (const id of UNLISTED) {
      const response = await request(id)
      response.resume()
      expect(response.statusCode).toBe(404)
    }
  } finally {
    await server.close()
  }
})
