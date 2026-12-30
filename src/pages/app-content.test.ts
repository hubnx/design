import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import app from '../../phone.config.ts'
import phone from '../../vite.phone.config.ts'
import { JOBS } from '../jobs.ts'
import { appContent, appLine } from './app-content.ts'

const page = readFileSync('app/index.html', 'utf8')
const google = 'https://play.google.com/store/apps/details?id=com.hubnx.design'
const apple = 'https://apps.apple.com/app/id0'
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const buttons = (html: string) => [...html.matchAll(/class="store-button" href="([^"]+)">([^<]+)</g)].map(match => match.slice(1))

test('the page offers the app in Google Play, and tells people with an iPhone what to do instead', () => {
  const html = appContent(page, { google })
  expect(html).not.toContain('<!--')
  expect(buttons(html)).toEqual([[google, 'Get it on Google Play']])
  expect(html).toContain('<title>Free poster maker app for Android · hubnx Design</title>')
  expect(html).toMatch(/<p class="on-computer">On a computer\? Open <strong>design\.hubnx\.com\/app\/<\/strong> on your Android phone or tablet\.<\/p>/)
  expect(html).toContain('There is no app for iPhone and iPad yet. On those, <a href="/">design in the browser</a>.')
  expect(html).not.toMatch(/App Store|apps\.apple\.com/)
  expect(words(appLine({ google }))).toContain('On an Android phone or tablet? Get the app : it works without internet.')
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

// What an iPhone reads before it opens a link to this site in the app: page by page, so a new page stays the browser's until it is named.
type Part = { '/': string, '?'?: Record<string, string>, exclude?: boolean }
const { appIDs, components } = JSON.parse(readFileSync('public/.well-known/apple-app-site-association.json', 'utf8')).applinks.details[0]
const fits = (pattern: string, words: string) =>
  new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('?', '.').replaceAll('*', '.*')}$`).test(words)
/** The first part that fits an address decides, and a value that isn't in the address counts as empty. */
function opensApp(address: string) {
  const { pathname, searchParams } = new URL(address, 'https://design.hubnx.com')
  const part = (components as Part[]).find(one => fits(one['/'], pathname)
    && Object.entries(one['?'] ?? {}).every(([name, pattern]) => fits(pattern, searchParams.get(name) ?? '')))
  return !!part && !part.exclude
}

test('an iPhone opens the start page, the jobs and the editor in the app, which holds them all', () => {
  expect(appIDs).toEqual([`HK389YH5KK.com.hubnx.${app.slug}`])
  const inApp = Object.keys(phone.build!.rolldownOptions!.input as Record<string, string>)
  for (const [key, path] of [['start', '/'], ['editor', '/editor/'], ...JOBS.map(job => [job.slug, job.path])] as const) {
    expect(inApp, path).toContain(key)
    expect(opensApp(path), path).toBe(true)
  }
  for (const search of ['template=flyer%2Fbake-sale', 'job=flyer', 'w=800&h=600']) expect(opensApp(`/editor/?${search}`), search).toBe(true)
})

test('a link to what only the browser has stays the browser’s: a saved design, the pages about the site, a wrong address', () => {
  for (const address of ['/editor/?doc=5e0c', '/editor/?template=flyer&doc=5e0c', '/editor/?import=5e0c', '/app/', '/feedback/', '/about/',
    '/privacy/#delete-a-report', '/terms/', '/licenses/', '/404.html', '/no-such-page/']) expect(opensApp(address), address).toBe(false)
  // Android before 15 reads no such exceptions and would open them all in the app. Its file comes once the app itself claims only what it holds.
  expect(existsSync('public/.well-known/assetlinks.json')).toBe(false)
})
