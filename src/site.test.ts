import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { LicensesPlaceholder, renderLicenses, shippedPackages } from '@hubnx/web-parts/licenses'
import { otherApps } from '@hubnx/web-parts/more-from-hub-nexus'
import { compileTemplate } from 'vue/compiler-sfc'
import { beforeAll, expect, test } from 'vitest'
import { transformedPages } from '../tests/helpers/site-pages.ts'
import { fontNotices, noticesAtSource } from '../vite.config.ts'
import { JOBS } from './jobs.ts'
import { listTemplates, thumbnailUrl } from './templates/catalogue.ts'

let pages: Record<string, string>
const information = ['about', 'app', 'privacy', 'terms', 'licenses', 'feedback']

beforeAll(async () => {
  pages = await transformedPages()
})

test('every page carries the icon, and every plain page links home before main and to all information pages after it', () => {
  for (const [name, html] of Object.entries(pages)) {
    expect(html, name).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg">')
    expect(html, name).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png">')
    if (name === 'editor') {
      expect(html).not.toMatch(/<header|<footer|site\.css|href="\/"/)
      continue
    }
    expect(html).toContain('/src/pages/site.css')
    // A wrong address, a phone with no app yet and a visitor without a file each get a link back in the text.
    expect(html.match(/href="\/"/g), name).toHaveLength(['notFound', 'open-figma-file'].includes(name) || html.includes('There is no app for') ? 2 : 1)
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

test('the privacy page says what a report carries, and where its address in the stores’ forms leads', () => {
  const html = pages.privacy!.replace(/\s+/g, ' ')
  for (const words of ['A report you send with <a href="/feedback/">Feedback</a> goes to Hub Nexus', 'The picture leaves out your designs, with their words and names',
    'keeps each report for 90 days', '<h2 id="delete-a-report">Delete a report</h2>', 'Write to <a href="mailto:design@hubnx.com"']) expect(html).toContain(words)
})

test('the privacy page speaks of the app for phones too, since both stores send people here', () => {
  const html = pages.privacy!.replace(/\s+/g, ' ')
  for (const words of ['<h2>The app for phones and tablets</h2>', 'It asks no server for anything, ours included.', 'If you test the app through Apple’s TestFlight']) expect(html).toContain(words)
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
    '/app/', '/open-figma-file/', '/feedback/', 'https://github.com/hubnx/design',
    ...otherApps('design').map(app => app.address), ...information.map(slug => `/${slug}/`), 'Appearance'])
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
  expect(html).toContain(`<p>We want hubnx Design to be the best free design app. What's missing? <a href="/feedback/">Tell us</a>.</p>`)
  expect(html).toMatch(/Canva.*Figma/)
  expect(html).toContain('<h2>More from Hub Nexus</h2>')
  expect(html).toContain('the next-generation productivity suite, free, with AI built in. hubnx Design is its design app.')
  const siblings = otherApps('design').map(app => app.address)
  const outbound = (page: string) => [...page.matchAll(/href="(https:[^"]+)" target="_blank" rel="noopener">/g)].map(match => match[1])
  expect(outbound(html)).toEqual(siblings)
  expect(outbound(pages.start)).toEqual(['https://github.com/hubnx/design', ...siblings])
  expect(html).not.toContain('<strong>hubnx Design</strong>')
  expect(html.slice(html.indexOf('<body>'))).not.toContain('https://design.hubnx.com')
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

test('every font the engine brings has its notice on the licenses page', () => {
  const files = readdirSync(fileURLToPath(new URL('../node_modules/@open-pencil/core/assets/', import.meta.url)))
  const families = new Set(files.filter(name => /\.(ttf|woff2)$/.test(name)).map(name => name.replace(/(Variable)?(-\w+)?\.\w+$/, '')))
  // A new one here needs a line in vite.config.ts › fontNotices.
  expect([...families].sort()).toEqual(['Caveat', 'Inter', 'NotoNaskhArabic', 'OpenPencilEmojiMetrics'])
  const notices = fontNotices().map(({ text }) => text)
  for (const owner of ['The Caveat Project Authors', 'The Inter Project Authors', 'The Noto Project Authors (https://github.com/notofonts/arabic)', '2021 Google Inc.']) {
    expect(notices.filter(text => text.split('\n')[0]!.includes(owner) && text.includes('SIL OPEN FONT LICENSE')), owner).toHaveLength(1)
  }
})
