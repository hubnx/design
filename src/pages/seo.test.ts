import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { platformSizes, type PlatformSize } from '@hubnx/web-parts/platform-sizes'
import { build } from 'vite'
import { beforeAll, describe, expect, test } from 'vitest'
import { builtPages, parsePage } from '../../tests/helpers/site-pages.ts'
import config from '../../vite.config.ts'
import { JOBS, type Job } from '../jobs.ts'
import { MAX_IMPORT_BYTES } from '../open-formats.ts'
import { listTemplates } from '../templates/catalogue.ts'
import { appContent } from './app-content.ts'
import { jobContent } from './job-content.ts'
import { startContent } from './start-content.ts'

const site = 'https://design.hubnx.com'

function render(job: Job, templates = listTemplates(job.slug)) {
  return jobContent(readFileSync(`${job.slug}/index.html`, 'utf8'), job, templates)
}

test.each([
  { slug: 'start', path: '/', page: () => startContent(readFileSync('index.html', 'utf8'), listTemplates) },
  { slug: 'app', path: '/app/', page: () => appContent(readFileSync('app/index.html', 'utf8')) },
  ...JOBS.map(job => ({ slug: job.slug, path: job.path, page: () => render(job) })),
])('$slug shares its own canonical URL, title, description and picture', ({ slug, path, page }) => {
  const head = page().match(/<head>(.*?)<\/head>/s)![1]!
  const url = site + path
  expect(head.match(/<link rel="canonical"[^>]*>/g)).toEqual([`<link rel="canonical" href="${url}">`])
  const title = head.match(/<title>([^<]+)<\/title>/)![1]
  const description = head.match(/<meta name="description" content="([^"]+)"/)![1]
  expect(head).toContain('<meta property="og:type" content="website">')
  expect(head).toContain('<meta property="og:site_name" content="hubnx Design">')
  expect(head).toContain(`<meta property="og:title" content="${title}">`)
  expect(head).toContain(`<meta property="og:description" content="${description}">`)
  expect(head).toContain(`<meta property="og:url" content="${url}">`)
  expect(head).toContain(`<meta property="og:image" content="${site}/share/${slug}.jpg">`)
  expect(head).toContain('<meta name="twitter:card" content="summary_large_image">')
  expect(title!.length, title).toBeLessThanOrEqual(60)
})

test('the page and share tags escape a job title exactly once', () => {
  const html = render({ ...JOBS[0], title: 'A & "B" <x>' })
  const intent = 'Free a &amp; &quot;b&quot; &lt;x&gt; maker'
  expect(html).toContain(`<title>${intent} and templates · hubnx Design</title>`)
  expect(html).toContain(`<meta name="description" content="${intent}: `)
  expect(html).toContain(`<meta property="og:title" content="${intent} and templates · hubnx Design">`)
  expect(html).toContain(`<meta property="og:description" content="${intent}: `)
  expect(html).toContain(`<h1>${intent}</h1>`)
})

const sizesByJob: Partial<Record<Job['slug'], PlatformSize[]>> = {
  'instagram-post': platformSizes.filter(size => size.platform === 'instagram' && ['post', 'story'].includes(size.kind)),
  'youtube-thumbnail': platformSizes.filter(size => size.kind === 'thumbnail'),
  banner: platformSizes.filter(size => size.kind === 'cover'),
  logo: platformSizes.filter(size => size.kind === 'profile'),
}

test.each(JOBS)('$slug shows only relevant current sizes, in platform order, after the how-to', job => {
  const html = render(job)
  const sizes = sizesByJob[job.slug]
  if (!sizes) {
    expect(html).not.toContain('class="sizes"')
    return
  }
  const section = html.match(/<section class="sizes">(.*?)<\/section>/s)![1]!
  expect(html.indexOf(section)).toBeGreaterThan(html.indexOf('</ol>'))
  expect(section).not.toMatch(/<a\b|tabindex|aria-/)
  expect(section).toMatch(/<table>\s*<caption>.+<\/caption>\s*<thead>/)
  expect([...section.matchAll(/<th scope="col">([^<]+)<\/th>/g)].map(match => match[1]))
    .toEqual(['Where', 'Size', 'Keep words inside', 'Largest file', 'Source'])

  const body = section.match(/<tbody>(.*?)<\/tbody>/s)![1]!
  const rows = body.match(/<tr>.*?<\/tr>/gs)!
  const where = (size: PlatformSize) => `<td>${size.platform} ${size.name.toLowerCase()}</td>`
  // None are retired today. Different platforms can share a name such as "Profile picture".
  for (const size of platformSizes) {
    if (size.retired) expect(body.toLowerCase()).not.toContain(where(size))
  }
  const current = sizes.filter(size => !size.retired)
  expect(rows).toHaveLength(current.length)
  for (const [index, size] of current.entries()) {
    const row = rows[index]!
    expect(row.toLowerCase()).toContain(where(size))
    expect(row).toContain(`${size.width} × ${size.height} px`)
    expect(row.includes('shown as a circle')).toBe(size.shape === 'circle')
    expect(row).toContain(size.covered.length
      ? `<span>${size.safe.width} × ${size.safe.height} px</span> ` : size.shape === 'circle' ? 'The circle' : 'All of it shows')
    expect(row).toContain(size.maxBytes ? `${size.maxBytes / 1024 ** 2} MB` : '–')
    expect(row).toContain(new URL(size.source.url).hostname)
    expect(row).toContain(`read ${size.source.checked}`)
    expect(row.includes("not the platform's own page")).toBe(!size.source.official)
  }
  const row = (name: string) => rows.find(each => each.includes(name))
  // Where the part lies: its size alone would have a story's words in its middle, and a thumbnail's at its foot.
  if (job.slug === 'instagram-post') {
    expect(row('Instagram Story or reel')).toContain('<span>1268 × 1306 px</span> from 358 px down')
    expect(row('Instagram Post, square')).toContain('<span>810 × 1080 px</span> in the middle')
  }
  if (job.slug === 'banner') expect(row('Facebook Page cover')).toContain('<span>756 × 315 px</span> in the middle')
  if (job.slug === 'youtube-thumbnail') {
    expect(body).toContain('<span>3840 × 1860 px</span> at the top')
    expect(body).toContain('read 2026-11-29')
  }
  if (job.slug === 'logo') {
    expect(rows.find(row => row.includes('Instagram Profile picture'))).toContain("not the platform's own page")
  }
})

test('only the last four of eight template images load lazily', () => {
  const job = JOBS[0]
  const html = render(job, listTemplates(job.slug).slice(0, 8))
  const images = html.match(/<img\b[^>]*>/g)!
  expect(images).toHaveLength(8)
  for (const image of images.slice(0, 4)) expect(image).not.toContain('loading=')
  for (const image of images.slice(4)) expect(image).toContain('loading="lazy"')
})

test('robots allows the site, excludes the editor and points to the sitemap and the file for agents', () => {
  expect(readFileSync('public/robots.txt', 'utf8').trim().split('\n')).toEqual([
    'User-agent: *', 'Allow: /', 'Disallow: /editor/', '', `Sitemap: ${site}/sitemap.xml`,
    `Sitemap: ${site}/templates.xml`, `Agentmap: ${site}/.well-known/ai-catalog.json`,
  ])
})

test('an address without a page gets a page of ours, kept out of search, that leads to the start page', () => {
  const html = readFileSync('404.html', 'utf8')
  expect(html).toContain('<meta name="robots" content="noindex" />')
  expect(html).toContain('<a href="/">')
})

const paths = ['/', ...JOBS.map(job => job.path), '/open-figma-file/', '/app/', '/about/', '/privacy/', '/terms/', '/licenses/']
test('the sitemap lists every public page in order and excludes the editor', () => {
  const xml = execFileSync('python3', ['-I', '-c', `
import json, xml.etree.ElementTree as ET
root = ET.parse('public/sitemap.xml').getroot()
print(json.dumps([root.tag, [[url.tag, loc.tag, loc.text] for url in root for loc in url]]))
`], { encoding: 'utf8' })
  const ns = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
  expect(JSON.parse(xml)).toEqual([`${ns}urlset`, paths.map(path => [`${ns}url`, `${ns}loc`, site + path])])
  expect(xml).not.toContain('/editor/')
})

describe('built site', () => {
  let pages: Record<string, string>
  beforeAll(async () => {
    // Rebuilding the editor alongside the phone build can starve both. src/template-pages.test.ts draws the templates' pictures and builds their pages.
    const { editor, template, ...input } = config.build!.rolldownOptions!.input as Record<string, string>
    pages = await builtPages({ ...config, configFile: false, build: { ...config.build, rolldownOptions: { input } } })
  })

  test.each(paths)('%s has one heading and a short, complete head matching the sitemap', path => {
    const html = pages[path.slice(1) + 'index.html']
    expect(html).toBeDefined()
    const page = parsePage(html)
    const head = page.getElementsByTagName('head')[0]
    const values = (tag: string, key: string, value: string, attribute: string) =>
      Array.from(head.getElementsByTagName(tag)).filter(node => node.getAttribute(key) === value).map(node => node.getAttribute(attribute))
    expect(values('link', 'rel', 'canonical', 'href')).toEqual([site + path])
    expect(page.getElementsByTagName('h1')).toHaveLength(1)
    const titles = head.getElementsByTagName('title')
    expect(titles).toHaveLength(1)
    expect(titles[0].textContent).toMatch(/^.{1,60}$/)
    expect(values('meta', 'name', 'description', 'content')).toEqual([expect.stringMatching(/^.{1,160}$/)])
    const pictures = values('meta', 'property', 'og:image', 'content')
    expect(pictures).toHaveLength(1)
    const image = new URL(pictures[0]!)
    expect(image.origin).toBe(site)
    expect(existsSync('public' + image.pathname), image.pathname).toBe(true)
    if (path !== '/app/' && !JOBS.some(job => job.path === path)) expect(image.pathname).toBe('/share/start.jpg')
  })

  test('the start page describes the free web app once, with its own words and no rating or reviews', () => {
    const head = parsePage(pages['index.html']).getElementsByTagName('head')[0]
    const data = Array.from(head.getElementsByTagName('script')).filter(tag => tag.getAttribute('type') === 'application/ld+json')
    expect(data).toHaveLength(1)
    const description = Array.from(head.getElementsByTagName('meta')).find(tag => tag.getAttribute('name') === 'description')
    expect(JSON.parse(data[0].textContent!)).toEqual({
      '@context': 'https://schema.org', '@type': 'WebApplication', name: 'hubnx Design',
      description: description!.getAttribute('content'), url: site + '/', image: site + '/share/start.jpg',
      applicationCategory: 'DesignApplication', operatingSystem: 'Web browser, iOS, iPadOS, Android', isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
      publisher: { '@type': 'Organization', name: 'Hub Nexus', url: 'https://www.hubnx.com' },
    })
  })

  test('the start section counts the listed templates and leads to the file tool before More apps', () => {
    const section = pages['index.html'].match(/<section class="what-it-does">(.*?)<\/section>\s*<section class="more-apps">/s)![1]
    expect(section).toContain(`one of ${listTemplates().length} templates`)
    expect(section).toContain('<a href="/open-figma-file/">Open a Figma file</a>')
    expect(section).toContain("What it can't do yet")
  })

  test('the file tool shows the import limit, with neither the size form nor Recent', () => {
    const html = pages['open-figma-file/index.html']
    expect(html).toContain(`limited to ${MAX_IMPORT_BYTES / 1024 ** 2} MB per file`)
    expect(html).toContain('<h1>Open a .fig file in your browser</h1>')
    expect(html).toContain('<a href="/">Start from a template</a>')
    expect(html).not.toMatch(/<form|recent-designs|Blank size/)
  })
})

test.each(['canonical', 'description'])('a page without a %s stops the site build and names the page', async missing => {
  await expect(build({
    configFile: 'vite.config.ts', configLoader: 'runner', logLevel: 'silent',
    build: { write: false, rolldownOptions: { input: 'about/index.html' } },
    plugins: [{
      name: 'remove-head-tag',
      transformIndexHtml(html) {
        const tag = missing === 'canonical' ? /<link rel="canonical"[^>]*>/ : /<meta name="description"[^>]*>/
        expect(html).toMatch(tag)
        return html.replace(tag, '')
      },
    }],
  })).rejects.toThrow('design.page_without_head: /about/index.html')
})
