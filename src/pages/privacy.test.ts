import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import site from '../../vite.config.ts'
import { phonePage } from './phone-pages.ts'

const read = (file: string) => readFileSync(file, 'utf8').replace(/\s+/g, ' ').trim()

test('the web privacy page describes the count, its storage and retention, and links to the plain notice', () => {
  const html = read('privacy/index.html')
  expect(html).toContain('Updated January 16, 2027.')
  expect(html).toContain([
    '<p>We count how many people finish a design, not who they are.',
    'The first time on a day that you download one, the page asks our server for one small file, <a href="/count.txt">count.txt</a>, with only the word "download" in the address.',
    'Our log keeps the date, the time and the address of each file asked for, and nothing else: no IP address, no browser name, nothing about your design.',
    'We delete the log after 30 days and keep only the daily totals.',
    "If your browser asks sites not to track you, it doesn't ask for that file.</p>",
    '<h2>What your browser remembers</h2>',
  ].join(' '))
  expect(html).toContain('closed the note about cleared designs. It also remembers the day of your last counted download, so that it asks for that file only once a day.')
  expect(read('public/count.txt')).toBe([
    'hubnx Design asks for this file the first time on a day that you download a design, with only the word "download" in the address.',
    "Our server's log keeps the date, the time and the address of each file asked for, for 30 days; then only the daily totals stay.",
    'It keeps no IP address, no browser name, no cookie, and nothing about your design.',
    "If your browser asks sites not to track you, it doesn't ask for this file.",
  ].join(' '))
})

test('no page denies the web count and the phone keeps its own privacy statement', () => {
  const inputs = site.build!.rolldownOptions!.input as Record<string, string>
  expect(Object.keys(inputs)).toContain('privacy')
  for (const file of Object.values(inputs)) expect(read(file), file).not.toContain('no visitor count')
  const phone = phonePage('/privacy/index.html', read('privacy/index.html'))
  expect(phone).toContain('The app itself counts nothing.')
  expect(phone).not.toContain('count.txt')
})
