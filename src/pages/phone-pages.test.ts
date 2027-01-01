import { existsSync, globSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { problemsIn } from '@hubnx/phone/settings'
import { afterAll, beforeAll, expect, test } from 'vitest'
import app from '../../phone.config.ts'
import { builtPages } from '../../tests/helpers/site-pages.ts'
import site from '../../vite.config.ts'
import { phonePage, policy } from './phone-pages.ts'

const read = (file: string) => readFileSync(file, 'utf8')
let pages: Record<string, string>
let outDir: string
beforeAll(async () => {
  outDir = mkdtempSync(join(tmpdir(), 'design-phone-'))
  pages = await builtPages({ configFile: 'vite.phone.config.ts', build: { outDir, write: true } })
})
afterAll(() => rmSync(outDir, { recursive: true }))

test('the app keeps the gallery but leaves template pictures, page links and sitemap on the site', () => {
  expect(existsSync(join(outDir, 'templates.xml'))).toBe(false)
  expect(existsSync(join(outDir, 'template-pictures'))).toBe(false)
  expect(pages['flyer/index.html']).toContain('/editor/?template=flyer%2Flost-pet')
  for (const html of Object.values(pages)) expect(html).not.toMatch(/by-name|templates by name|href="\/flyer\/lost-pet\/|template-pictures/)
})

test('the shell accepts the settings, and the icon is a 1024 px RGB square', () => {
  expect(problemsIn(app)).toEqual([])
  const png = readFileSync(app.icon)
  expect(png.toString('ascii', 1, 4)).toBe('PNG')
  expect([png.readUInt32BE(16), png.readUInt32BE(20), png[25]]).toEqual([1024, 1024, 2])
  const backgrounds = [...read('src/styles/tokens.css').matchAll(/--page: (#[\da-f]+);/g)]
  expect(app.background).toEqual({ light: backgrounds[0][1], dark: backgrounds[1][1] })
})

test('every bundled page starts with the app’s policy and names no other server', () => {
  const inputs = Object.entries(site.build!.rolldownOptions!.input as Record<string, string>)
  const webOnly = ['feedback', 'app', 'open-figma-file', 'template']
  for (const key of webOnly) expect(inputs.map(([name]) => name)).toContain(key)
  expect(Object.keys(pages).sort()).toEqual(inputs.filter(([key]) => !webOnly.includes(key)).map(([, file]) => relative('.', file)).sort())
  for (const [file, html] of Object.entries(pages)) {
    expect(html.split('<head>')[1]?.trimStart().split('>')[0], file).toBe(`<meta http-equiv="Content-Security-Policy" content="${policy}"`)
    expect(html, file).not.toMatch(/(?:src|href)="(?:https?:)?\/\/|href="\/(?:feedback|app)\/|app-line|rel="canonical"|"(?:og|twitter):|application\/ld\+json/)
  }
})

test('the phone retains the original information heads and leaves the new start section on the site', () => {
  expect(read('index.html')).toContain('class="what-it-does"')
  expect(pages['index.html']).not.toMatch(/what-it-does|What you can do here|open-figma-file/)
  expect(pages['about/index.html']).toContain('<title>About hubnx Design</title>')
  for (const slug of ['about', 'privacy', 'terms']) expect(pages[`${slug}/index.html`]).not.toContain('name="description"')
  expect(pages['licenses/index.html']).toContain('name="description" content="The open-source code hubnx Design is built on, each with its license."')
})

test('the phone build leaves out what the site tells search engines, and the count with its request', () => {
  expect(existsSync(join(outDir, 'favicon.svg'))).toBe(true)
  for (const name of ['robots.txt', 'sitemap.xml', 'count.txt', 'count']) {
    expect(existsSync(join('public', name)), name).toBe(true)
    expect(existsSync(join(outDir, name)), name).toBe(false)
  }
  const code = globSync('assets/**/*.js', { cwd: outDir })
  expect(code.length).toBeGreaterThan(10)
  expect(read('src/download/job-count.ts')).toContain('/count/download.txt')
  for (const file of code) expect(read(join(outDir, file)), file).not.toContain('/count/download.txt')
})

// The public copy of this code comes without infra/.
test.runIf(existsSync('infra'))('the app’s policy is the site’s, limited to local files', () => {
  const sources = read('infra/site.yaml').match(/Sources: "([^"]+)"/)![1]
  expect(sources).toContain("connect-src 'self' data: blob: https://www.hubnx.com")
  expect(policy).toBe(sources.replace(' https://www.hubnx.com', '').replace("; frame-ancestors 'none'", ''))
})

test('only device wording is visible, including every gallery', () => {
  expect(read('index.html')).toContain('in your browser')
  expect(pages['index.html']).toContain('A free design app. No account, and no watermark on anything you save.')
  expect(pages['index.html']).toContain('Choose a file from this device')
  expect(pages['index.html']).toContain('Your designs stay on this device, in this app. Deleting the app deletes them, so keep a copy with Save as file.')
  expect(pages['about/index.html']).toContain('you can try Design without creating an account.')
  expect(pages['terms/index.html']).toContain('These terms are about the app as we provide it.')
  expect(pages['banner/index.html']).toContain('Page header')
  expect(read('index.html')).toContain('class="more-apps"')
  for (const [file, html] of Object.entries(pages)) {
    if (file === 'licenses/index.html') continue
    const body = html.split('<body>')[1]!
    expect(body, file).not.toMatch(/more-apps|more-from-hub-nexus/)
    expect(body.replace(/<[^>]+>/g, ''), file).not.toMatch(/browser|website|Safari|Chrome|Android|Google Play|App Store|iPhone/i)
  }
})

test('changing or repeating a sentence stops the build and names it', () => {
  const html = read('index.html')
  const sentence = 'Drop or paste a file here'
  for (const next of ['', sentence + sentence]) {
    expect(() => phonePage('/index.html', html.replace(sentence, next))).toThrow(sentence)
  }
})

test('feedback opens mail, keeping the words inside the About sentence only', () => {
  const link = '<a href="/feedback/">Feedback</a>'
  const about = read('about/index.html').replace('</main>', '<a href="/feedback/">Tell us</a></main>') + '<footer>' + link + '</footer>'
  const mail = '<a href="mailto:design@hubnx.com">'
  expect(phonePage('/about/index.html', about)).toContain(mail + 'Tell us</a>')
  expect(phonePage('/about/index.html', about)).toContain(mail + 'Write to us</a>')
  const html = link + link + '<script type="application/ld+json">{}</script>'
  expect(phonePage('/job/index.html', html)).toBe((mail + 'Write to us</a>').repeat(2))
})

test('the whole privacy page is the app’s own, with a direct mail link', () => {
  const main = pages['privacy/index.html'].match(/<main.*?<\/main>/s)![0]
  expect(main).toBe(read('phone/privacy.html').trim())
  expect(main).toContain('It asks no server for anything, ours included')
  expect(main).toContain('The camera opens when you choose to take a photo.')
  expect(main).toContain('Your device’s own backup may hold them too.')
  expect(main).toContain('It never says who.')
  expect(main).toContain('<em>Write to us</em> opens your own mail.')
  expect(main).toContain('<a href="mailto:design@hubnx.com">design@hubnx.com</a>')
})

test('source requests and embedded files stay local', () => {
  const external = /(?:fetch\s*\(|new URL\s*\(|src\s*=)\s*['"` ]https?:\/\//
  expect('fetch("https://example.org")').toMatch(external)
  for (const file of globSync('src/**/*.*')) {
    if (!file.endsWith('.test.ts')) expect(read(file), file).not.toMatch(external)
  }
})
