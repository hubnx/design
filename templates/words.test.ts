// Rule: a template is copied by strangers all through 2027. So every date in one exists, falls on the weekday beside it and
// is still to come, a small copy never drops what a reader acts on, nothing runs out of its frame, and no name, address or
// number in one belongs to anybody.
import { globSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { layOutTemplate } from '../src/engine/lay-out-template.ts'

const templateYear = 2027
const opens = Date.UTC(2026, 11, 30) // the day hubnx Design opens

const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const day = String.raw`\b(?:sun|mon|tue(?:s)?|wed(?:nes)?|thu(?:rs|r)?|fri|sat(?:ur)?)(?:day)?s?\b\.?`
const month = String.raw`\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b\.?`
const number = String.raw`\d{1,2}(?:st|nd|rd|th)?(?!\d)`
// "June 6", "6 June", "June 6–7", "6–7 June" or "June 6 – July 2", with the year where one follows.
const oneDate = `(?:${month} ${number}|(?<!\\d)${number} ${month})`
const dates = new RegExp(`(?:(?<!\\d)${number} ?[–-] ?${number} ${month}|${oneDate}(?: ?(?:–|-|to|through) ?(?:${oneDate}|${number}(?! ?[ap]m)))?)(?:,? (20\\d\\d))?`, 'gi')
const days = new RegExp(`(${day})(?: ?(–|-|to|through|&|and) ?(${day}))?`, 'gi')

type Span = { text: string; at: number; end: number }
const spans = (line: string, pattern: RegExp) => [...line.matchAll(pattern)].map((match) => ({ match, text: match[0], at: match.index, end: match.index + match[0].length }))
const distance = (a: Span, b: Span) => Math.max(a.at - b.end, b.at - a.end)

/** The dates a line names, the last day of a range too. A day that doesn't exist, such as February 29 in 2027, has no time. */
function datesIn(line: string) {
  return spans(line, dates).map(({ match, ...span }) => {
    const year = Number(match[1] ?? templateYear)
    const named = [...span.text.matchAll(new RegExp(month, 'gi'))].map(([name]) => months.indexOf(name.slice(0, 3).toLowerCase()))
    const [first, last = first] = [...span.text.replace(/20\d\d$/, '').matchAll(/\d{1,2}/g)].map(Number)
    const time = (index: number, on: number) => {
      const date = new Date(Date.UTC(year, index, on))
      return date.getUTCDate() === on ? date.getTime() : NaN
    }
    return {
      ...span, start: time(named[0]!, first!), end: time(named.at(-1)!, last!),
      deadline: /\b(?:by|before) $/i.test(line.slice(0, span.at).replace(new RegExp(`${day},? $`, 'i'), '')),
      yearNamed: match[1] !== undefined,
    }
  })
}

/** The weekdays a line names: "Fri", "Sat & Sun" or "Tuesday to Sunday". Days something is closed say nothing of a date. */
function daysIn(line: string) {
  return spans(line, days).filter(({ at }) => !/\b(?:closed|except)(?: on)? $/i.test(line.slice(0, at))).map(({ match, ...span }) => {
    const [first, last] = [match[1]!, match[3] ?? match[1]!].map((name) => weekdays.indexOf(name.slice(0, 3).toLowerCase())) as [number, number]
    const between = Array.from({ length: 7 }, (_, on) => (first + on) % 7)
    return { ...span, both: /&|and/i.test(match[2] ?? ''), first, last, run: between.slice(0, between.indexOf(last) + 1) }
  })
}

type Day = ReturnType<typeof daysIn>[number]
type Date_ = ReturnType<typeof datesIn>[number]
function fits(day: Day, date: Date_) {
  const [start, end] = [date.start, date.end].map((time) => new Date(time).getUTCDay()) as [number, number]
  if (day.both) return start === day.first && end === day.last // "Sat & Sun · June 5–6"
  return day.run.includes(start) && (day.run.length === 1 || day.run.includes(end)) // "Opening Fri", "Tuesday to Sunday"
}

/** Each weekday goes with the date nearest to it in its line. A line with a date alone goes with the nearest line that has a weekday alone. */
function wrongDates(lines: string[]) {
  const wrong = lines.flatMap((line) => datesIn(line).filter(({ start, end }) => Number.isNaN(start + end)).map(({ text }) => `${text} doesn’t exist`))
  const read = lines.map((line) => ({ line, dates: datesIn(line), days: daysIn(line) }))
  read.forEach(({ line, dates, days }, at) => {
    if (dates.length && days.length) {
      for (const day of days) {
        const nearest = dates.toSorted((a, b) => distance(day, a) - distance(day, b))[0]!
        const own = days.toSorted((a, b) => distance(nearest, a) - distance(nearest, b))[0]!
        if (own === day && !fits(day, nearest)) wrong.push(line)
      }
      return
    }
    const date = dates.find(({ deadline }) => !deadline)
    if (!date) return
    const beside = read.map((other, index) => ({ ...other, away: Math.abs(index - at) }))
      .filter((other) => other.days.length && !other.dates.length).sort((a, b) => a.away - b.away)
    const near = beside.filter(({ away }) => away === beside[0]!.away)
    if (near.length && !near.some((other) => other.days.some((day) => fits(day, date)))) wrong.push(`${near[0]!.line} / ${line}`)
  })
  return wrong
}

/** What is over before anybody can use the template, and a reply asked for after the event it is for. */
function pastDates(lines: string[]) {
  const all = lines.flatMap(datesIn)
  const event = Math.min(...all.filter(({ deadline }) => !deadline).map(({ start }) => start))
  const half = 183 * 86_400_000 // a reply by December for a party in January is meant for the year before
  const over = all.filter(({ end }) => end < opens)
  const late = all.filter(({ deadline, start, yearNamed }) => deadline && start >= event && (yearNamed || start - event < half))
  // A year that began something, a class's year and a tax year aren't dates to come.
  const years = lines.flatMap((line) => [...line.replace(dates, '').matchAll(/(?<!(?:est\.?|since|founded|class of) )\b202[0-6]\b(?! tax)/gi)].map(([year]) => `${year} in “${line}”`))
  return [...over.map(({ text }) => `${text} is over`), ...late.map(({ text }) => `by ${text} is too late`), ...years]
}

// Any name ending in a domain, with or without an @ before it. `.example` is reserved: it never belongs to anybody.
const addresses = (line: string) => [...line.matchAll(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi)].map((match) => match[0])
  .filter((address) => !address.toLowerCase().endsWith('.example'))

// Instagram, TikTok and X allow no hyphen in a name, so one that has a hyphen can't be anybody's.
const handles = (line: string) => [...line.matchAll(/(?<![\w.-])@[\w.-]+/g)].map((match) => match[0]).filter((handle) => !handle.includes('-'))

// A US number outside 555-0100 to 555-0199, or a UK one outside Ofcom's, the ranges kept for fiction.
const usNumber = /(?<![\d,])(?:\(\d{3}\) ?|\d{3}[-. ])\d{3}[-. ]\d{4}(?!\d)|(?<![\d-])\d{3}-\d{4}(?!\d)/g
const ukNumber = /(?<![\d-])(?:\+44 ?(?:\(0\) ?)?|0)\d(?:[ -]?\d){8,9}(?!\d)/g
const ofcom = /^0(?:1(?:1[3-8]|[2-6]1)4960|1914980|1632960|2079460|2896496|2920180|306999\d|7700900|8081570|9098790)\d{3}$/
const realNumbers = (line: string) => [
  ...[...line.matchAll(usNumber)].map((match) => match[0]).filter((phone) => !/555[-. ]01\d\d$/.test(phone)),
  ...[...line.matchAll(ukNumber)].map((match) => match[0]).filter((phone) => !ofcom.test(phone.replace(/^\+44/, '0').replace(/\(0\)|\D/g, ''))),
]

// Makes, venues, clubs and streets that stood in a template once and are somebody's.
const theirs = [
  'Alaskan Way', 'Bell Harbor', 'Brooklyn Bridge', 'Brooklyn Grange', 'Cedar Park', 'Clay St(?:reet)?, (?:Oakland|Portland)', 'Dale Street, Manchester',
  'Elm St, Concord', 'Grace Community Church', 'High St, Exeter', 'Kestrel ?Cycles', 'King St(?:reet)?, (?:Bristol|Leeds)', 'Kyoto Botanical', 'Lake Park',
  'Linden Street, Providence', 'Lyric Theatre', 'Mazda', 'Metro FC', 'Mill Lane, York', 'Museum of Glass', 'MX-5', 'North St, Bristol', 'NW 11th',
  'NW Flanders', 'Oak Ridge Dr, Austin', 'Olive Lane, Mesa', 'Pier 6', 'Pine St, Salem', 'Quay Gallery', 'Quay Street, Falmouth', 'Rex Cinema',
  'Riverfront (?:Park|Plaza)', 'Sunday Dispatch', 'Union St(?:reet)?, (?:Providence|Troy)', 'Waterfront Park', 'Waverly Place', 'Wharf St, Portland',
]
const realNames = (line: string) => [...line.matchAll(new RegExp(String.raw`\b(?:${theirs.join('|')})`, 'gi'))].map((match) => match[0])

// What a reader acts on: a price, a date, a time, an address, a number, and how to book or reply.
const acts = new RegExp([
  String.raw`[$£€]\d[\d,.]*`, String.raw`\bfree (?:admission|entry|for all|parking)\b`, String.raw`\b\d{1,2}(?:[:.]\d\d)? ?[ap]m\b`, dates.source, day,
  String.raw`\b\d{1,5} (?:[a-z’']+ ){1,3}(?:st|street|ave|avenue|rd|road|lane|dr|drive|row|way|blvd|terrace|place)\b`,
  usNumber.source, ukNumber.source, String.raw`\b[\w@-]+\.example\b`,
  String.raw`\b(?:tickets?|rsvp|sign up|register|call|book (?:a|at|by|your)|text (?:me|us))\b`,
].join('|').replaceAll('(20', '(?:20'), 'gi')
const alike = (words: string) => words.toLowerCase().replace(/[:.]00/g, '').replace(/\s+/g, '')
function droppedFacts(lines: { text: string; drops: boolean }[]) {
  const stays = alike(lines.filter(({ drops }) => !drops).map(({ text }) => text).join(' '))
  return lines.filter(({ drops }) => drops).flatMap(({ text }) => [...text.matchAll(acts)].map((match) => match[0]).filter((fact) => !stays.includes(alike(fact))))
}

const files = globSync('*.jsx', { cwd: new URL('.', import.meta.url).pathname }).sort()
const templates: { file: string; lines: Awaited<ReturnType<typeof layOutTemplate>>['lines']; spills: string[] }[] = []
for (const file of files) templates.push({ file, ...await layOutTemplate(readFileSync(new URL(file, import.meta.url), 'utf8')) })
type Template = (typeof templates)[number]

const found = (check: (template: Template) => string[], among = templates) => among.flatMap((template) => check(template).map((bad) => `${template.file}: ${bad}`))
const inLines = (check: (line: string) => string[]) => found(({ lines }) => lines.flatMap(({ text }) => check(text)))
const texts = ({ lines }: Template) => lines.map(({ text }) => text)

test('the checks read every template', () => {
  expect(files.length).toBeGreaterThan(150)
  for (const { file, lines } of templates) expect(lines.length, file).toBeGreaterThan(0)
})

test('every date exists and falls on the weekday beside it, in its line or the nearest', () => {
  expect(wrongDates(['Sat & Sun · June 6–7'])).toEqual(['Sat & Sun · June 6–7'])
  expect(wrongDates(['Saturday, June 19 · Fri, 13 June'])).toEqual(['Saturday, June 19 · Fri, 13 June'])
  expect(wrongDates(['Fridays starting April 8'])).toEqual(['Fridays starting April 8'])
  expect(wrongDates(['Nov 6 – Dec 12 · Opening Fri 6 pm'])).toEqual(['Nov 6 – Dec 12 · Opening Fri 6 pm'])
  expect(wrongDates(['Saturday Bake Sale', 'On the table', 'May 16 · 9 am–1 pm'])).toEqual(['Saturday Bake Sale / May 16 · 9 am–1 pm'])
  expect(wrongDates(['Starting January 10', 'Monday to Friday'])).toEqual(['Monday to Friday / Starting January 10'])
  expect(wrongDates(['Monday, February 29'])).toContain('February 29 doesn’t exist')
  expect(wrongDates(['31 June', 'Feb 29, 2028'])).toEqual(['31 June doesn’t exist'])
  expect(wrongDates([
    'Fri, June 13, 2025', 'Nov 5 – Dec 12 · Opening Fri 6 pm', 'Sat & Sun · June 5–6', 'Saturday, June 12 · RSVP by June 4', 'Saturdays, Feb 6 to Apr 10',
  ])).toEqual([])
  expect(wrongDates(['MAY 21', 'Friday at 6 pm', 'Call Ana by May 12', 'Closed Mondays'])).toEqual([])
  expect(found((template) => wrongDates(texts(template)))).toEqual([])
})

test('nothing a template announces is over when Design opens, and a reply is due before its event', () => {
  expect(pastDates(['Saturday, June 13, 2026', 'Fall 2026 roster'])).toEqual(['June 13, 2026 is over', '2026 in “Fall 2026 roster”'])
  expect(pastDates(['Saturday, June 12', 'RSVP to Sam by June 20'])).toEqual(['by June 20 is too late'])
  expect(pastDates(['Saturday, January 9', 'Reply by December 30', 'Order by Friday, March 5'])).toEqual(['by March 5 is too late'])
  expect(pastDates(['December 31, 2026', 'Class of 2007', 'Est. 2021', '2026 tax preparation'])).toEqual([])
  expect(pastDates(['Saturday, June 12', 'RSVP by June 4'])).toEqual([])
  expect(found((template) => pastDates(texts(template)))).toEqual([])
})

test('no web address, email or handle belongs to anybody', () => {
  expect(addresses('lea@iris.studio or irisstudio.example')).toEqual(['iris.studio'])
  expect(handles('Follow @kilnandclay or @kiln-and-clay · lea@irisstudio.example')).toEqual(['@kilnandclay'])
  expect(inLines(addresses)).toEqual([])
  expect(inLines(handles)).toEqual([])
})

test('every phone number is one kept for fiction', () => {
  expect(realNumbers('(503) 555-0142 or (503) 867-5309')).toEqual(['(503) 867-5309'])
  expect(realNumbers('0131 496 0148 or 0131 555 0148')).toEqual(['0131 555 0148'])
  expect(realNumbers('020 7946 0135, +44 (0)20 7946 0135 or 020 7946 1000')).toEqual(['020 7946 1000'])
  expect(realNumbers('01632 960123, 07700 900456, 0808 157 0999, 07911 123456')).toEqual(['07911 123456'])
  expect(inLines(realNumbers)).toEqual([])
})

test('no real make, venue, club or street comes back', () => {
  expect(realNames('2021 Mazda MX-5 at Pier 66')).toEqual(['Mazda', 'MX-5', 'Pier 6'])
  expect(inLines(realNames)).toEqual([])
})

test('a small copy never drops a price, a date, a time, a place or how to book', () => {
  const line = (text: string, drops = false) => ({ text, drops })
  expect(droppedFacts([line('Jazz'), line('$30 at the door', true), line('Tickets at the gate', true)])).toEqual(['$30', 'Tickets'])
  expect(droppedFacts([line('Open 7:00 am – 4:00 pm'), line('Fresh bread from 7 am', true)])).toEqual([])
  // A video's picture sends nobody anywhere: its prices and dates are only its look.
  expect(found(({ lines }) => droppedFacts(lines), templates.filter(({ file }) => !file.includes('thumbnail')))).toEqual([])
})

test('nothing runs out of its frame', () => {
  expect(found(({ spills }) => spills)).toEqual([])
})
