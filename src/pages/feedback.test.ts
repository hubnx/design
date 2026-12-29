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

// The Node DOM parses the markup but lacks innerHTML, selectors and events.
// Give the nodes the shared form actually renders those browser operations.
function enableForm(holder: HTMLElement) {
  Object.defineProperty(holder, 'innerHTML', { set(html: string) {
    const form = parsePage(html).documentElement
    holder.appendChild(holder.ownerDocument.importNode(form, true))
    for (const element of [holder, ...holder.getElementsByTagName('*')]) {
      const events = new EventTarget()
      Object.assign(element, {
        addEventListener: events.addEventListener.bind(events),
        dispatchEvent: events.dispatchEvent.bind(events),
        querySelector(selector: string) {
          return Array.from(element.getElementsByTagName('*')).find(node =>
            selector === node.localName ||
            selector === `${node.localName}[type="${node.getAttribute('type')}"]` ||
            selector === `[data-part="${node.getAttribute('data-part')}"]`) ?? null
        },
        querySelectorAll(selector: string) {
          expect(selector).toBe('textarea, input, .segmented')
          return Array.from(element.getElementsByTagName('*')).filter(node =>
            ['textarea', 'input'].includes(node.localName) || node.getAttribute('class') === 'segmented')
        },
      })
    }
  } })
}

test('the page sends one text-only report to Hub Nexus and thanks the sender on success', async () => {
  const page = parsePage(pages.feedback)
  const holder = page.getElementById('feedback')!
  const thanks = page.getElementById('feedback-thanks')!
  thanks.hidden = thanks.hasAttribute('hidden')
  thanks.focus = vi.fn()
  expect(thanks.hidden).toBe(true)
  enableForm(holder)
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
  expect(holder.getElementsByTagName('form')).toHaveLength(1)
  const form = holder.getElementsByTagName('form')[0]!
  const message = form.getElementsByTagName('textarea')[0]!
  const email = form.getElementsByTagName('input')[0]!
  const send = Array.from(form.getElementsByTagName('button')).find(button => button.textContent === 'Send')!
  expect(message.getAttribute('id')).toBe('feedback-message')
  expect(email.getAttribute('type')).toBe('email')
  expect(send.getAttribute('type')).toBe('submit')
  for (const control of [message, email, send]) {
    expect(control.hasAttribute('disabled')).toBe(false)
    expect(control.hasAttribute('hidden')).toBe(false)
  }
  message.value = 'Please add more poster sizes.'
  email.value = 'reply@example.org'
  expect(form.dispatchEvent(new Event('submit', { cancelable: true }))).toBe(false)
  expect(send.disabled).toBe(true)
  expect(message.inert && email.inert).toBe(true)
  await vi.waitFor(() => expect(thanks.hidden).toBe(false), { timeout: 10_000 })
  expect(send.disabled).toBe(false)
  expect(holder.hidden).toBe(true)
  expect(thanks.textContent).toBe('Thanks. We read every message.')
  expect(thanks.focus).toHaveBeenCalledOnce()
  expect(post).toHaveBeenCalledExactlyOnceWith('https://www.hubnx.com/api/feedback', expect.objectContaining({ method: 'POST' }))
  const report = JSON.parse(post.mock.calls[0]![1]!.body as string)
  expect(report).toMatchObject({ app: { name: 'design' }, subject: 'Problem: hubnx Design', message: message.value, email: email.value })
  expect(report).not.toHaveProperty('screenshot')
})
