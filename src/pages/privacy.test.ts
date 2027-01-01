import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import site from '../../vite.config.ts'
import { phonePage } from './phone-pages.ts'

const read = (file: string) => readFileSync(file, 'utf8').replace(/\s+/g, ' ').trim()

test('the web privacy page describes the count, its storage and retention, and links to the plain notice', () => {
  const html = read('privacy/index.html')
  expect(html).toContain('Updated January 8, 2027.')
  expect(html).toContain([
    '<p>We count how many people finish a design, not who they are.',
    'The first time on a day that you download one, the page asks our server for one small file with only the word "download" in its name (<a href="/count.txt">more about it</a>).',
    'Our log keeps the date, the time and which page or file was asked for, and nothing else: no IP address, no browser name, nothing about your design.',
    'We delete the log after 30 days and keep only the daily totals.',
    "If your browser asks sites not to track you, it doesn't ask for that file.</p>",
    '<h2>What your browser remembers</h2>',
  ].join(' '))
  expect(html).toContain('closed the note about cleared designs. It also remembers the day of your last counted download, so that it asks for that file only once a day.')
})

test('the file requested on download points to the plain notice', () => {
  expect(readFileSync('public/count/download.txt', 'utf8')).toBe(
    'hubnx Design asks for this file when you download a design, once a day at most. What our log keeps: https://design.hubnx.com/count.txt\n',
  )
})

test('the notice names the download file and explains what the log leaves out', () => {
  expect(read('public/count.txt')).toBe([
    'hubnx Design asks our server for a small file the first time on a day that you download a design: count/download.txt.',
    'Our log keeps the date, the time and which page or file was asked for, for 30 days; then only the daily totals stay.',
    'It keeps no IP address, no browser name, no cookie, and nothing about your design: whatever stands after a question mark in an address is left out.',
    "If your browser asks sites not to track you, Design doesn't ask for the file.",
  ].join(' '))
})

test('the README lists both feedback and the daily web download request', () => {
  const readme = read('README.md')
  expect(readme).toContain('Only two things are sent: a feedback report, when you press *Send*, and, in the web app, the first time you download a design on a day, a request for [one small file](https://design.hubnx.com/count.txt) by which we count how many people finish one.')
  expect(readme).not.toContain('The one thing the app sends')
})

test('no page denies the web count and the phone keeps its own privacy statement', () => {
  const inputs = site.build!.rolldownOptions!.input as Record<string, string>
  expect(Object.keys(inputs)).toContain('privacy')
  for (const file of Object.values(inputs)) expect(read(file), file).not.toContain('no visitor count')
  const phone = phonePage('/privacy/index.html', read('privacy/index.html'))
  expect(phone).toContain('The app itself counts nothing.')
  expect(phone).not.toContain('count.txt')
})
