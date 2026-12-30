import { existsSync, globSync, readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { problemsIn } from '@hubnx/phone/settings'
import { build } from 'vite'
import { beforeAll, expect, test } from 'vitest'
import app from '../../phone.config.ts'
import site from '../../vite.config.ts'
import { phonePage, policy } from './phone-pages.ts'

const read = (file: string) => readFileSync(file, 'utf8')
const pages: Record<string, string> = {}
beforeAll(async () => {
  const result = await build({
    configFile: 'vite.phone.config.ts', configLoader: 'runner', logLevel: 'error',
    build: { write: false, minify: false },
  })
  for (const bundle of [result].flat()) {
    for (const file of bundle.output) {
      if (file.type === 'asset' && file.fileName.endsWith('.html')) pages[file.fileName] = String(file.source)
    }
  }
})

test('the shell accepts the settings, and the icon is a 1024 px RGB square', () => {
  expect(problemsIn(app)).toEqual([])
  const png = readFileSync(app.icon)
  expect(png.toString('ascii', 1, 4)).toBe('PNG')
  expect([png.readUInt32BE(16), png.readUInt32BE(20), png[25]]).toEqual([1024, 1024, 2])
  const backgrounds = [...read('src/styles/tokens.css').matchAll(/--page: (#[\da-f]+);/g)]
  expect(app.background).toEqual({ light: backgrounds[0][1], dark: backgrounds[1][1] })
})

test('every site page except feedback and the app’s own starts with the app’s policy and names no other server', () => {
  const inputs = Object.entries(site.build!.rolldownOptions!.input as Record<string, string>)
  expect(Object.keys(pages).sort()).toEqual(inputs.filter(([key]) => !['feedback', 'app'].includes(key)).map(([, file]) => relative('.', file)).sort())
  for (const [file, html] of Object.entries(pages)) {
    expect(html.split('<head>')[1]?.trimStart().split('>')[0], file).toBe(`<meta http-equiv="Content-Security-Policy" content="${policy}"`)
    expect(html, file).not.toMatch(/(?:src|href)="(?:https?:)?\/\/|href="\/(?:feedback|app)\/|app-line|rel="canonical"|"(?:og|twitter):|application\/ld\+json/)
  }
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
  expect(pages['index.html']).toContain('Your designs stay on this device. It can clear them when it runs out of space, so keep a copy with Save as file.')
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
