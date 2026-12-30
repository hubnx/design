import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import app from '../../phone.config.ts'
import site from '../../vite.config.ts'
import phone from '../../vite.phone.config.ts'
import { appContent, appLine } from './app-content.ts'

const page = readFileSync('app/index.html', 'utf8')
const google = 'https://play.google.com/store/apps/details?id=com.hubnx.design'
const apple = 'https://apps.apple.com/app/id0'
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const buttons = (html: string) => [...html.matchAll(/class="store-button" href="([^"]+)">([^<]+)</g)].map(match => match.slice(1))

test('the page offers the app in Google Play, and tells people with an iPhone what to do instead', () => {
  const html = appContent(page)
  expect(html).not.toContain('<!--')
  expect(buttons(html)).toEqual([[google, 'Get it on Google Play']])
  expect(html).toContain('<title>Free poster maker app for Android · hubnx Design</title>')
  expect(html).toMatch(/<p class="on-computer">On a computer\? Open <strong>design\.hubnx\.com\/app\/<\/strong> on your Android phone or tablet\.<\/p>/)
  expect(html).toContain('There is no app for iPhone and iPad yet. On those, <a href="/">design in the browser</a>.')
  expect(html).not.toMatch(/App Store|apps\.apple\.com/)
  expect(words(appLine())).toContain('On an Android phone or tablet? Get the app : it works without internet.')
})

test('with an address at Apple the page and the line on the others speak of every phone', () => {
  const html = appContent(page, { google, apple })
  expect(buttons(html)).toEqual([[apple, 'Download on the App Store'], [google, 'Get it on Google Play']])
  expect(html).toContain('<title>Free poster maker app for iPhone and Android · hubnx Design</title>')
  expect(words(html)).toContain('on your phone or tablet.')
  expect(html).not.toMatch(/no app for|Android phone/)
  expect(words(appLine({ google, apple }))).toContain('On a phone or tablet? Get the app')
})

test('the oldest phones named are the oldest the app runs on', () => {
  expect(app.oldest).toMatchObject({ ios: '18.0', android: 26 }) // 26 is Android 8
  expect(words(appContent(page, { google, apple }))).toMatch(/For iOS or iPadOS 18 and later\..*For Android 8 and later\./)
})

// What a phone reads before it opens a link to this site in the app. A key or a name wrong there, and links open the browser
// without a word.
const said = (file: string) => JSON.parse(readFileSync(`public/.well-known/${file}`, 'utf8'))
const handles = 'delegate_permission/common.handle_all_urls'

test('Google’s file names the app and the three keys Google Play may have signed it with; Apple’s names it at our account', () => {
  const [{ relation, target }] = said('assetlinks.json')
  expect(relation).toEqual([handles])
  expect(target).toMatchObject({ namespace: 'android_app', package_name: `com.hubnx.${app.slug}` })
  expect(new Set(target.sha256_cert_fingerprints).size).toBe(3)
  for (const key of target.sha256_cert_fingerprints) expect(key).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/)
  expect(said('apple-app-site-association.json').applinks.details[0].appIDs).toEqual([`HK389YH5KK.com.hubnx.${app.slug}`])
})

test('a link opens the app where the app holds the page, and the browser where it doesn’t', () => {
  const inputs = (config: typeof site) => Object.keys(config.build!.rolldownOptions!.input as Record<string, string>)
  const inApp = new Set(inputs(phone))
  for (const patterns of [
    said('assetlinks.json')[0].relation_extensions[handles].dynamic_app_link_components,
    said('apple-app-site-association.json').applinks.details[0].components,
  ] as { '/': string, exclude?: boolean }[][]) {
    // The first pattern that fits an address decides, on both phones.
    const opensApp = (path: string) => !patterns.find(one => new RegExp(`^${one['/'].replaceAll('*', '.*')}$`).test(path))!.exclude
    for (const key of inputs(site).filter(name => name !== 'notFound')) {
      const path = key === 'start' ? '/' : `/${key}/`
      expect(existsSync(`.${path}index.html`), path).toBe(true)
      expect(opensApp(path), path).toBe(inApp.has(key))
    }
    expect(opensApp('/editor/?template=flyer%2Fbake-sale')).toBe(true)
  }
})
