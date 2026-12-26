import { beforeAll, expect, onTestFinished, test, vi } from 'vitest'
import { parsePage, transformedPages } from '../../tests/helpers/site-pages.ts'
import { Feedback } from './feedback.ts'

let pages: Record<string, string>
beforeAll(async () => {
  pages = await transformedPages()
})

test('feedback identifies Design to Hub Nexus and gives its support address', () => {
  expect(Feedback).toEqual({ key: 'design', name: 'hubnx Design', support: 'design@hubnx.com' })
})

test('the standalone form is a build entry excluded from search', () => {
  expect(pages.feedback).toContain('<meta name="robots" content="noindex"')
  expect(pages.feedback.match(/<h1>/g)).toHaveLength(1)
  expect(pages.feedback).toContain('<h1>Send feedback</h1>')
  expect(pages.feedback).toContain('<div id="feedback"></div>')
  expect(pages.feedback).toContain('/src/pages/feedback-page.ts')
})

test('every footer loads the popup handler once and About also invites a reply in the text', async () => {
  for (const [name, html] of Object.entries(pages)) {
    if (name === 'editor') continue
    expect(html.slice(html.indexOf('<footer>')), name).toContain('<a href="/feedback/">Feedback</a>')
    expect(html.match(/\/src\/pages\/feedback-links\.ts/g), name).toHaveLength(1)
  }
  expect(pages.about).toContain(`What's missing? <a href="/feedback/">Tell us</a>.`)
  const register = vi.fn()
  vi.doMock('@hubnx/web-parts/feedback-link', () => ({ openFeedbackLinksAsPopup: register }))
  await import('./feedback-links.ts')
  expect(register).toHaveBeenCalledExactlyOnceWith(Feedback)
})

test('the page sends one text-only report to Hub Nexus and thanks the sender on success', async () => {
  const page = parsePage(pages.feedback)
  const holder = page.getElementById('feedback')!
  const thanks = page.getElementById('feedback-thanks')!
  thanks.hidden = thanks.hasAttribute('hidden')
  thanks.focus = vi.fn()
  expect(thanks.hidden).toBe(true)
  // The Node DOM has no interactive fields. Send a submit event through the real form listener.
  const form = new EventTarget()
  const message = Object.assign(new EventTarget(), { value: 'Please add more poster sizes.' })
  Object.assign(holder, {
    querySelector: (selector: string) => selector === 'form' ? form : null,
    querySelectorAll: () => [message],
  })
  const fields = new Map<string, object>([
    ['textarea', message], ['input[type="email"]', Object.assign(new EventTarget(), { value: '' })],
    ['button[type="submit"]', {}], ['[data-part="status"]', {}],
  ])
  Object.assign(form, { querySelector: (selector: string) => fields.get(selector) })
  const post = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }))
  onTestFinished(() => { vi.unstubAllGlobals() })
  vi.stubGlobal('document', page)
  vi.stubGlobal('location', new URL('https://design.hubnx.com/feedback/'))
  vi.stubGlobal('innerWidth', 320)
  vi.stubGlobal('innerHeight', 640)
  vi.stubGlobal('devicePixelRatio', 1)
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('fetch', post)
  await import('./feedback-page.ts')
  expect(holder.innerHTML).toContain('id="feedback-message"')
  expect(form.dispatchEvent(new Event('submit', { cancelable: true }))).toBe(false)
  await vi.waitFor(() => expect(thanks.hidden).toBe(false), { timeout: 10_000 })
  expect(thanks.textContent).toBe('Thanks. We read every message.')
  expect(thanks.focus).toHaveBeenCalledOnce()
  expect(post).toHaveBeenCalledExactlyOnceWith('https://www.hubnx.com/api/feedback', expect.objectContaining({ method: 'POST' }))
  const report = JSON.parse(post.mock.calls[0]![1]!.body as string)
  expect(report).toMatchObject({ app: { name: 'design' }, subject: 'Problem: hubnx Design', message: message.value })
  expect(report).not.toHaveProperty('screenshot')
})
