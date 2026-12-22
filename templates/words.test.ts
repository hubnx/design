// Rule: a template is used through 2027 and copied by strangers, so every weekday beside a date is right, and no web
// address, email or US phone number in one can belong to anybody.
import { globSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const templateYear = 2027

const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const day = String.raw`\b(?:sun|mon|tue(?:s)?|wed(?:nes)?|thu(?:rs|r)?|fri|sat(?:ur)?)(?:day)?s?\b\.?`
const month = String.raw`\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b\.?`
const number = String.raw`\d{1,2}(?:st|nd|rd|th)?(?!\d)`
// "June 6–7" or "6–7 June": the first day, and the last where a range is written.
const date = `(?:(${month}) (${number})(?: ?[–-] ?(${number}))?|(${number})(?: ?[–-] ?(${number}))? (${month}))`
const beside = new RegExp(`(${day})(?: ?(?:&|and|–|-) ?(${day}))?(?: ?[,·|] ?| )${date}(?:,? (20\\d\\d))?`, 'gi')

/** The words a reader sees, one line for each Text layer. */
function words(source: string) {
  return [...source.matchAll(/<Text\b[^>]*?>(.*?)<\/Text>/gs)].map((text) => text[1]!
    .replace(/\{"([^"]*)"\}/g, (_, inner: string) => inner.replaceAll('\\n', ' '))
    .replaceAll('&amp;', '&').replace(/\s+/g, ' ').trim())
}

function wrongDays(line: string) {
  return [...line.matchAll(beside)].filter((match) => {
    const [, first, second, monthBefore, dayBefore, lastBefore, dayAfter, lastAfter, monthAfter, named] = match
    const year = Number(named ?? line.match(/\b20\d\d\b/)?.[0] ?? templateYear)
    const index = months.indexOf((monthBefore ?? monthAfter)!.slice(0, 3).toLowerCase())
    const start = parseInt(dayBefore ?? dayAfter!)
    const end = parseInt(lastBefore ?? lastAfter ?? String(start + 1))
    const weekday = (on: number) => days[new Date(Date.UTC(year, index, on)).getUTCDay()]
    return first!.slice(0, 3).toLowerCase() !== weekday(start)
      || (second !== undefined && second.slice(0, 3).toLowerCase() !== weekday(end))
  }).map((match) => match[0])
}

// Any name ending in a domain, with or without an @ before it. `.example` is reserved: it never belongs to anybody.
const addresses = (line: string) => [...line.matchAll(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi)].map((match) => match[0])
  .filter((address) => !address.toLowerCase().endsWith('.example'))

// A US number outside 555-0100 to 555-0199, the range kept for fiction.
const realNumbers = (line: string) => [...line.matchAll(/(?<![\d,])(?:\(\d{3}\) ?|\d{3}[-. ])\d{3}[-. ]\d{4}(?!\d)|(?<![\d-])\d{3}-\d{4}(?!\d)/g)]
  .map((match) => match[0]).filter((phone) => !/555[-. ]01\d\d$/.test(phone))

const files = globSync('*.jsx', { cwd: new URL('.', import.meta.url).pathname }).sort()
const lines = files.flatMap((file) => words(readFileSync(new URL(file, import.meta.url), 'utf8')).map((line) => ({ file, line })))
const found = (check: (line: string) => string[]) => lines.flatMap(({ file, line }) => check(line).map((bad) => `${file}: ${bad}`))

test('the checks read every template', () => {
  expect(files.length).toBeGreaterThan(150)
  expect(lines.length).toBeGreaterThan(files.length)
})

test('every weekday beside a date is right for the template year, or for the year the text names', () => {
  expect(wrongDays('Sat & Sun · June 6–7')).toEqual(['Sat & Sun · June 6–7'])
  expect(wrongDays('Saturday, June 19 · Fri, 13 June')).toEqual(['Fri, 13 June'])
  expect(wrongDays('Fri, June 13, 2025')).toEqual([])
  expect(found(wrongDays)).toEqual([])
})

test('no web address or email belongs to anybody', () => {
  expect(addresses('lea@iris.studio or irisstudio.example')).toEqual(['iris.studio'])
  expect(found(addresses)).toEqual([])
})

test('every US phone number is one kept for fiction', () => {
  expect(realNumbers('(503) 555-0142 or (503) 867-5309')).toEqual(['(503) 867-5309'])
  expect(found(realNumbers)).toEqual([])
})
