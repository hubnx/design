import { readFileSync } from 'node:fs'
import { afterAll, expect, test, vi } from 'vitest'
import { JOBS } from './jobs.ts'

const html = readFileSync('index.html', 'utf8')
function createElement(tag: string) {
  const children: unknown[] = []
  return { tag, href: '', innerHTML: '', children, append: (...items: unknown[]) => children.push(...items) }
}
const links: ReturnType<typeof createElement>[] = []
const errors = { 'width-error': { innerHTML: '' }, 'height-error': { innerHTML: '' } }
function numberField(error: keyof typeof errors) {
  return Object.assign(new EventTarget(), {
    valueAsNumber: NaN, ariaInvalid: null, focus: vi.fn(),
    getAttribute: (key: string) => key === 'aria-describedby' ? error : null,
  })
}
const width = numberField('width-error')
const height = numberField('height-error')
const form = Object.assign(new EventTarget(), { querySelectorAll: () => [width, height] })

vi.stubGlobal('document', {
  querySelector(selector: string) {
    if (selector === 'main.start nav[aria-label="Design jobs"]') return { append: (link: typeof links[number]) => links.push(link) }
    if (selector === 'main.start form') return form
    throw new Error('Unexpected selector ' + selector)
  },
  getElementById: (id: keyof typeof errors) => errors[id],
  createElement,
})
await import('./pages/start-shell.ts')
afterAll(() => { vi.unstubAllGlobals() })

test('the main job navigation has one focusable link per job in catalogue order', () => {
  expect(html.match(/<h1>.*?<\/h1>/g)).toEqual(['<h1>What are you making?</h1>'])
  expect(html).toMatch(/<main class="start">\s*<h1>.*<\/h1>\s*<nav [^>]*aria-label="Design jobs"/)
  expect(links).toHaveLength(8)
  expect(links.map(link => link.href)).toEqual(JOBS.map(job => job.path))
  for (const [index, job] of JOBS.entries()) {
    const link = links[index]!
    expect(link).toMatchObject({ tag: 'a' })
    expect(link.innerHTML).toMatch(/^<svg aria-hidden="true".*stroke="currentColor".*<\/svg>$/)
    expect(link.children).toMatchObject([
      { textContent: job.title },
      { textContent: `${job.defaultWidth} × ${job.defaultHeight} px` },
    ])
  }
  expect(new Set(links.map(link => link.innerHTML)).size).toBe(8)
})

test('invalid dimensions block submission and report both errors until corrected', () => {
  expect(html).toContain('action="/editor/" method="get"')
  expect(html.match(/<input type="number" name="[wh]" required min="1" step="1"/g)).toHaveLength(2)
  const submit = () => form.dispatchEvent(new Event('submit', { cancelable: true }))
  for (const invalid of [NaN, 0, -1, 2.5, Number.MAX_SAFE_INTEGER + 1]) {
    width.valueAsNumber = invalid
    expect(submit()).toBe(false)
    expect(width.ariaInvalid).toBe('true')
    expect(errors['width-error'].innerHTML).toContain('whole number')
    expect(errors['height-error'].innerHTML).toContain('whole number')
  }
  expect(width.focus).toHaveBeenCalled()
  expect(height.focus).not.toHaveBeenCalled()
  width.valueAsNumber = 1
  width.dispatchEvent(new Event('input'))
  expect(errors['width-error'].innerHTML).toBe('')
  expect(submit()).toBe(false)
  expect(height.focus).toHaveBeenCalled()
  height.valueAsNumber = 720
  expect(submit()).toBe(true)
  expect(errors['height-error'].innerHTML).toBe('')
})
