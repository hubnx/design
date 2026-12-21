import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LicensesPlaceholder, renderLicenses, shippedPackages } from '@hubnx/web-parts/licenses'
import { otherApps, type AppSlug } from '@hubnx/web-parts/more-from-hub-nexus'
import { createServer } from 'vite'
import { compileTemplate } from 'vue/compiler-sfc'
import { beforeAll, expect, test } from 'vitest'
import config, { noticesAtSource } from '../vite.config.ts'
import { JOBS } from './jobs.ts'
import { listTemplates, thumbnailUrl } from './templates/catalogue.ts'

const pages: Record<string, string> = {}
const information = ['about', 'privacy', 'terms', 'licenses']

beforeAll(async () => {
  // Let Vite insert the tags in document order, without opening a port or watching files.
  const vite = await createServer({
    configFile: false, plugins: config.plugins,
    server: { middlewareMode: true, watch: null, hmr: false, preTransformRequests: false },
    optimizeDeps: { noDiscovery: true },
  })
  try {
    const inputs = config.build!.rolldownOptions!.input as Record<string, string>
    for (const [name, file] of Object.entries(inputs)) {
      pages[name] = await vite.transformIndexHtml('/' + relative('.', file), readFileSync(file, 'utf8'))
    }
  } finally {
    await vite.close()
  }
})

test('every page carries the icon, and every plain page links home once before main and to all information pages after it', () => {
  for (const [name, html] of Object.entries(pages)) {
    expect(html, name).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg">')
    expect(html, name).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png">')
    if (name === 'editor') {
      expect(html).not.toMatch(/<header|<footer|site\.css|href="\/"/)
      continue
    }
    expect(html).toContain('/src/pages/site.css')
    expect(html.match(/href="\/"/g), name).toHaveLength(1)
    expect(html).toMatch(/<header>\s*<a href="\/"><img src="\/favicon.svg" alt="" width="28" height="28">hubnx Design<\/a>\s*<\/header>\s*<main/)
    const footer = html.slice(html.indexOf('<footer>'))
    expect(html.indexOf('<footer>')).toBeGreaterThan(html.indexOf('</main>'))
    expect(footer).toContain('<nav')
    expect([...footer.matchAll(/href="([^"]+)"/g)].map(match => match[1]))
      .toEqual(information.map(slug => `/${slug}/`))
    expect(html.split('class="more-from-hub-nexus"').length - 1, name).toBe(['about', 'start'].includes(name) ? 1 : 0)
  }
})

test('the start page shows every job without a script: the picture its gallery opens with, its name and its size', () => {
  const html = pages.start!
  expect(html).not.toContain('<!--')
  expect(html).toMatch(/<h1>What are you making\?<\/h1>\s*<p class="lede">[^<]+<\/p>\s*<nav class="card-grid" aria-label="Design jobs">/)
  const cards = html.match(/<nav class="card-grid"[^>]*>(.*?)<\/nav>/s)![1]!.match(/<a .*?<\/a>/gs)!
  expect(cards).toHaveLength(JOBS.length)
  for (const [index, { slug, path, title, defaultWidth, defaultHeight }] of JOBS.entries()) {
    const { id, width, height } = listTemplates(slug)[0]!
    expect(cards[index]!.replace(/\s+/g, ' ')).toBe(`<a class="design-card" href="${path}"> `
      + `<img src="${thumbnailUrl(id)}" alt="" width="${width}" height="${height}" /> `
      + `<span>${title}</span> <small>${defaultWidth} × ${defaultHeight} px</small> </a>`)
  }
})

test('start Tab order runs from home through the jobs and blank size to the footer', () => {
  const order: string[] = []
  compileTemplate({
    source: pages.start, filename: 'index.html', id: 'start',
    compilerOptions: { nodeTransforms: [node => {
      if (!('tag' in node)) return
      const attributes = Object.fromEntries(node.props.flatMap(prop =>
        'value' in prop ? [[prop.name, prop.value?.content ?? '']] : []))
      expect(attributes).not.toHaveProperty('tabindex')
      if ('disabled' in attributes || 'hidden' in attributes) return
      if (attributes['aria-label'] === 'Design jobs') order.push('Design jobs')
      if (node.tag === 'a') order.push(attributes.href)
      if (node.tag === 'input') order.push(attributes.name)
      if (node.tag === 'button') order.push(node.children[0]?.loc.source)
    }] },
  })
  expect(order).toEqual(['/', 'Design jobs', ...JOBS.map(job => job.path), 'w', 'h', 'Create design', 'Open',
    ...[...pages.start!.matchAll(/<a [^>]*href="(https:[^"]+)"/g)].map(link => link[1]),
    ...information.map(slug => `/${slug}/`)])
  expect(pages.start.match(/aria-live="polite"/g)).toHaveLength(1)
  expect(pages.start!.split('</form>')[0]).not.toContain('role="alert"')
})

test('the first nav still takes the jobs and each job keeps its first main link for the editor', () => {
  expect(pages.start.match(/<nav[^>]*>/)?.[0]).toMatch(/^<nav\b[^>]*aria-label="Design jobs"/)
  for (const { slug } of JOBS) {
    const firstLink = pages[slug].match(/<main\b.*?(<a\b[^>]*>)/s)?.[1]
    expect(firstLink, slug).toContain(`href="/editor/?job=${slug}"`)
  }
})

test('information pages have distinct titles and a single heading in the reading column', () => {
  const titles = new Set()
  for (const slug of information) {
    const html = pages[slug]
    expect(html).toContain('<html lang="en">')
    expect(html).toContain('name="viewport"')
    expect(html).toMatch(/<main class="information">\s*<h1>[^<]+<\/h1>/)
    expect(html.match(/<h1>/g)).toHaveLength(1)
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1]
    expect(title).toContain('hubnx Design')
    titles.add(title)
  }
  expect(titles.size).toBe(information.length)
})

test('About asks what is missing and shows the complete shared list once, excluding Design', () => {
  const html = pages.about
  expect(html).toContain("<p>We want hubnx Design to be the best free design app. What's missing?</p>")
  expect(html).toMatch(/Canva.*Figma/)
  expect(html).toContain('<h2>More from Hub Nexus</h2>')
  expect(html).toContain('the next-generation productivity suite, free, with AI built in. Design is next.')
  const siblings = otherApps('design' as AppSlug)
  for (const page of [html, pages.start!.slice(pages.start!.indexOf('<main'))]) {
    const links = [...page.matchAll(/href="(https:[^"]+)" target="_blank" rel="noopener">/g)].map(match => match[1])
    expect(links).toEqual(siblings.map(app => app.address))
  }
  expect(html).not.toContain('<strong>hubnx Design</strong>')
  expect(html).not.toContain('https://design.hubnx.com')
})

test('Licenses keeps a separate AGPL source link and the collector marker until build', () => {
  expect(pages.licenses).toMatch(/<a href="https:\/\/github.com\/hubnx\/design" target="_blank" rel="noopener">hubnx Design source code<span [^>]+> \(opens in a new tab\)<\/span><\/a> · AGPL-3.0/)
  expect(pages.licenses).toContain(LicensesPlaceholder)
  expect(pages.terms).toMatch(/<main[^>]*>.*href="\/licenses\/".*<\/main>/s)
})

test('installed engine modules include the full notices alongside the WebAssembly build', () => {
  const ids = ['@open-pencil/core', '@open-pencil/canvaskit'].map(name => fileURLToPath(import.meta.resolve(name)))
  const html = renderLicenses(shippedPackages(ids, { atSource: noticesAtSource() }))
  expect(html).toContain('OpenPencil contributors')
  expect(html).toContain('## Skia')
  expect(html).toContain('The FreeType Project LICENSE')
})
