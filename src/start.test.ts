import { readFileSync } from 'node:fs'
import { afterAll, afterEach, expect, onTestFinished, test, vi } from 'vitest'
import { parseEditorLaunch } from './editor/route.ts'
import { CANNOT_OPEN_FILE, OPEN_FILE_ACCEPT } from './open-formats.ts'
import { createPendingFileStore } from './pending-file.ts'
import { createBrowserStore } from './storage/browser-store.ts'
import { createStubIndexedDB } from './storage/stub-idb.ts'

const html = readFileSync('index.html', 'utf8')
type FakeElement = { tag: string; dataset: DOMStringMap; className: string; href: string; innerHTML: string; textContent: string; children: FakeElement[] }
function createElement(tag: string) {
  const children: FakeElement[] = []
  return {
    tag, dataset: {} as DOMStringMap, className: '', href: '', innerHTML: '', textContent: '', children, remove() {},
    append(...items: ReturnType<typeof createElement>[]) {
      children.push(...items)
      for (const item of items) item.remove = () => { children.splice(children.indexOf(item), 1) }
    },
  }
}
const errors = { 'width-error': { innerHTML: '' }, 'height-error': { innerHTML: '' }, 'open-error': { innerHTML: '' } }
function numberField(error: keyof typeof errors) {
  return Object.assign(new EventTarget(), {
    valueAsNumber: NaN, ariaInvalid: null, focus: vi.fn(),
    getAttribute: (key: string) => key === 'aria-describedby' ? error : null,
  })
}
const width = numberField('width-error')
const height = numberField('height-error')
const form = Object.assign(new EventTarget(), { querySelectorAll: () => [width, height] })

const picker = Object.assign(new EventTarget(), { accept: '', value: '', files: [] as File[], click: vi.fn() })
const openButton = new EventTarget()
const dropZone = { dataset: {} as DOMStringMap, querySelector: (tag: string) => tag === 'input' ? picker : openButton }
const status = { textContent: '' }
const main = createElement('main')
const assign = vi.fn<(url: string) => void>()
const stop = vi.fn()
const stub = createStubIndexedDB()
const files = createPendingFileStore(stub.idb)
let feedbackOpen = false
vi.stubGlobal('indexedDB', stub.idb)
vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { assign }, stop }))

vi.stubGlobal('document', {
  querySelector(selector: string) {
    if (selector === '.feedback-popup[open]') return feedbackOpen ? {} : null
    if (selector === 'main.start form') return form
    if (selector === 'main.start .drop-zone') return dropZone
    if (selector === 'main.start .open-section') return { after: main.append }
    throw new Error('Unexpected selector ' + selector)
  },
  getElementById: (id: keyof typeof errors | 'open-status') => id === 'open-status' ? status : errors[id],
  createElement,
})
// Before the start page opens: a file still on its way, and one whose editor never loaded, over a day ago.
await files.put('today', new File(['1'], 'Today.fig'))
vi.useFakeTimers({ toFake: ['Date'], now: 0 })
await files.put('stale', new File(['1'], 'Stale.fig'))
vi.useRealTimers()
await import('./pages/start-shell.ts')

const pick = (...chosen: File[]) => { picker.files = chosen; picker.dispatchEvent(new Event('change')) }
function fire(type: string, detail: object = {}) {
  const event = Object.assign(new Event(type, { cancelable: true }), detail)
  window.dispatchEvent(event)
  return event
}
const holding = (...held: File[]) => ({ types: [held.length ? 'Files' : 'text/plain'], files: held, dropEffect: 'none' })
/** The files waiting for an editor. */
const waiting = () => new Promise<{ key: string; name: string }[]>(resolve => {
  const opening = stub.idb.open('hubnx-design-pending', 1)
  opening.onupgradeneeded = () => { opening.result.createObjectStore('files', { keyPath: 'key' }) }
  opening.onsuccess = () => {
    const all = opening.result.transaction(['files'], 'readonly').objectStore('files').getAll()
    all.onsuccess = () => resolve(all.result)
  }
})
const stored = async () => (await waiting()).map(({ name }) => name)
const comeBack = () => fire('pageshow', { persisted: true })
const leaves = (times = 1) => vi.waitFor(() => expect(assign).toHaveBeenCalledTimes(times), { timeout: 10_000 })

afterEach(async () => {
  feedbackOpen = false
  delete dropZone.dataset.dragOver
  comeBack()
  vi.useRealTimers()
  vi.restoreAllMocks()
  assign.mockClear()
  stop.mockClear()
  for (const { key } of await waiting()) await files.take(key)
})
afterAll(() => { vi.unstubAllGlobals() })

// First, while what was stored before the page opened is still there.
test('a file left for a day goes when the start page is opened, before any other file', async () => {
  await vi.waitFor(async () => expect(await stored()).toEqual(['Today.fig']), { timeout: 10_000 })
})

test('invalid dimensions block submission and report both errors until corrected', () => {
  expect(html).toContain('action="/editor/" method="get"')
  expect(html.match(/<input type="number" name="[wh]" required min="1" step="1"/g)).toHaveLength(2)
  const submit = () => form.dispatchEvent(new Event('submit', { cancelable: true }))
  for (const invalid of [NaN, 0, -1, 2.5, Infinity]) {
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

test('a page with more pixels than a download can hold is refused until either side is smaller', () => {
  const submit = () => form.dispatchEvent(new Event('submit', { cancelable: true }))
  width.valueAsNumber = 8193
  height.valueAsNumber = 8192
  expect(submit()).toBe(false)
  expect([errors['width-error'].innerHTML, height.ariaInvalid]).toEqual(['', 'true'])
  expect(errors['height-error'].innerHTML).toContain('too large to download')
  expect(errors['height-error'].innerHTML).toContain('8192 × 8192 px')
  width.valueAsNumber = 8192
  width.dispatchEvent(new Event('input'))
  expect(errors['height-error'].innerHTML).toBe('')
  expect(submit()).toBe(true)
  // One long side is fine while the page as a whole is.
  width.valueAsNumber = 16_384
  height.valueAsNumber = 4096
  expect(submit()).toBe(true)
})

test('a file that can’t be read, or never arrives, says so, stores nothing and leaves Open ready', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const broken = Object.assign(new File(['1'], 'Moved.fig'), { arrayBuffer: () => Promise.reject(new Error('NotReadableError')) })
  pick(broken)
  await vi.waitFor(() => expect(errors['open-error'].innerHTML).toContain('Couldn’t read that file'), { timeout: 10_000 })
  expect(status.textContent).toBe('')

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  pick(Object.assign(new File(['1'], 'Cloud.fig'), { arrayBuffer: () => new Promise<ArrayBuffer>(() => {}) }))
  expect(errors['open-error'].innerHTML).toBe('')
  await vi.advanceTimersByTimeAsync(29_000)
  expect(status.textContent).toBe('Opening…')
  await vi.advanceTimersByTimeAsync(1_000)
  expect(errors['open-error'].innerHTML).toContain('Couldn’t read that file')
  vi.useRealTimers()
  expect(await stored()).toEqual([])
  expect(assign).not.toHaveBeenCalled()

  pick(new File(['1'], 'Here.fig'))
  await leaves()
})

test.each([
  { way: 'Open', bring: (...brought: File[]) => pick(...brought) },
  { way: 'a drop', bring: (...brought: File[]) => fire('drop', { dataTransfer: holding(...brought) }) },
  { way: 'a paste', bring: (...brought: File[]) => fire('paste', { clipboardData: holding(...brought) }) },
])('$way hands its first file to the editor, once', async ({ bring }) => {
  const event = bring(new File(['<svg/>'], 'Mark.SVG'), new File(['2'], 'second.png'))
  expect(event?.defaultPrevented ?? true).toBe(true)
  await leaves()
  const launch = parseEditorLaunch(new URL(assign.mock.lastCall![0], 'https://design.hubnx.com').search)
  const key = launch.kind === 'import' ? launch.key : ''
  const file = await files.take(key)
  expect(file?.name).toBe('Mark.SVG')
  expect(await file?.text()).toBe('<svg/>')
  expect(await files.take(key)).toBeNull()
})

test.each(['drop', 'paste'])('an image %s cannot take a feedback draft to the editor', async way => {
  const image = holding(new File(['1'], 'image.png', { type: 'image/png' }))
  const bring = () => fire(way, way === 'drop' ? { dataTransfer: image } : { clipboardData: image })
  feedbackOpen = true
  const event = bring()
  expect(status.textContent).toBe('')
  expect(await stored()).toEqual([])
  expect(assign).not.toHaveBeenCalled()
  // Prevent the browser opening a dropped file, but leave pasted text to the message field.
  expect(event.defaultPrevented).toBe(way === 'drop')
  feedbackOpen = false
  bring()
  expect(status.textContent).toBe('Opening…')
  await leaves()
})

test('dragging a file over feedback offers no drop behind the dialog', () => {
  const dataTransfer = holding(new File(['1'], 'image.png'))
  fire('dragover', { dataTransfer })
  expect(dropZone.dataset.dragOver).toBe('true')
  feedbackOpen = true
  expect(fire('dragover', { dataTransfer }).defaultPrevented).toBe(true)
  expect(dataTransfer.dropEffect).toBe('none')
  expect(dropZone.dataset.dragOver).toBeUndefined()
})

test('a file still being stored when feedback opens cannot navigate away with the draft', async () => {
  fire('drop', { dataTransfer: holding(new File(['1'], 'image.png')) })
  expect(status.textContent).toBe('Opening…')
  feedbackOpen = true
  await vi.waitFor(() => expect(!status.textContent || assign.mock.calls.length > 0).toBe(true), { timeout: 10_000 })
  expect(assign).not.toHaveBeenCalled()
  await vi.waitFor(async () => expect(await stored()).toEqual([]), { timeout: 10_000 })
})

test('Open lists what the editor can open, and the zone lights up only under a file', () => {
  openButton.dispatchEvent(new Event('click'))
  expect(picker.click).toHaveBeenCalledOnce()
  expect(picker.accept).toBe(OPEN_FILE_ACCEPT)
  const over = holding(new File(['1'], 'a.png'))
  expect(fire('dragover', { dataTransfer: holding() }).defaultPrevented).toBe(false)
  expect(dropZone.dataset.dragOver).toBeUndefined()
  expect(fire('dragover', { dataTransfer: over }).defaultPrevented).toBe(true)
  expect(over.dropEffect).toBe('copy')
  expect(dropZone.dataset.dragOver).toBe('true')
  fire('dragleave', { relatedTarget: null })
  expect(dropZone.dataset.dragOver).toBeUndefined()
})

test('dropped and pasted text, and cells pasted in a size field, go their usual way', () => {
  const cell = { clipboardData: holding(new File(['1'], 'image.png')) }
  const inField = new Event('paste', { cancelable: true })
  Object.defineProperty(inField, 'target', { value: { tagName: 'INPUT' } })
  window.dispatchEvent(Object.assign(inField, cell))
  for (const event of [inField, fire('paste', { clipboardData: holding() }), fire('drop', { dataTransfer: holding() })]) {
    expect(event.defaultPrevented).toBe(false)
  }
  expect(status.textContent).toBe('')
})

test('Open warns before staging a file over 100 MB in browser storage', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const before = await stored()
  pick(new File([new ArrayBuffer(101 * 1024 * 1024)], 'large.fig'))
  expect(errors['open-error'].innerHTML).toContain('over 100 MB')
  expect(status.textContent).toBe('')
  expect(await stored()).toEqual(before)
  expect(assign).not.toHaveBeenCalled()
})

test('a file it can’t open and storage that refuses each say so, and the next file still opens', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const alert = errors['open-error']
  pick(new File(['Hello'], 'notes.txt', { type: 'text/plain' }))
  expect(alert.innerHTML).toContain(CANNOT_OPEN_FILE)
  stub.failNextWrite = new Error('Quota')
  pick(new File(['fig'], 'Poster.fig'))
  await vi.waitFor(() => expect(alert.innerHTML).toContain('browser storage'), { timeout: 10_000 })
  expect(assign).not.toHaveBeenCalled()
  pick(new File(['fig'], 'Poster.fig'))
  expect(alert.innerHTML).toBe('')
  await leaves()
})

test('of two files the newer one opens, and the earlier one isn’t kept', async () => {
  const keys = ['one', 'two', 'three'].map((_, index) => `${index}0000000-0000-4000-8000-000000000000` as const)
  const next = vi.spyOn(crypto, 'randomUUID')
  for (const key of keys) next.mockReturnValueOnce(key)
  const opened = () => assign.mock.calls.map(([url]) => url)
  pick(new File(['1'], 'first.png'))
  fire('drop', { dataTransfer: holding(new File(['2'], 'second.png')) })
  expect(status.textContent).toBe('Opening…')
  await leaves()
  expect(opened()).toEqual([`/editor/?import=${keys[1]}`])
  // The editor is slow to load, and the person has found the right file.
  pick(new File(['3'], 'third.png'))
  await leaves(2)
  expect(opened()[1]).toBe(`/editor/?import=${keys[2]}`)
  await vi.waitFor(async () => expect(await stored()).toEqual(['third.png']), { timeout: 10_000 })
  // Two more at once: the one overtaken while it was being stored takes the third with it.
  pick(new File(['4'], 'fourth.png'))
  pick(new File(['5'], 'fifth.png'))
  await vi.waitFor(async () => expect(await stored()).toEqual(['fifth.png']), { timeout: 10_000 })
})

test.each(['while it is stored', 'while its editor loads'])('a file it can’t open, chosen %s, lets the one before it go', async when => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  pick(new File(['1'], 'first.png'))
  if (when === 'while its editor loads') await leaves()
  expect(stop).not.toHaveBeenCalled()
  fire('drop', { dataTransfer: holding(new File(['Hello'], 'notes.txt', { type: 'text/plain' })) })
  expect(stop).toHaveBeenCalledOnce()
  expect(status.textContent).toBe('')
  await vi.waitFor(async () => expect(await stored()).toEqual([]), { timeout: 10_000 })
  expect(assign).toHaveBeenCalledTimes(when === 'while its editor loads' ? 1 : 0)
  expect(errors['open-error'].innerHTML).toContain(CANNOT_OPEN_FILE)
})

test('a newer file stops the editor that is loading for the one before', async () => {
  pick(new File(['1'], 'first.png'))
  await leaves()
  expect(stop).not.toHaveBeenCalled()
  pick(new File(['2'], 'second.png'))
  // At once: storing the second one may take a while.
  expect(stop).toHaveBeenCalledOnce()
  await leaves(2)
})

test('a file that storage doesn’t take in 30 seconds says so, and “Opening…” goes', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.useFakeTimers({ toFake: ['setTimeout'] })
  // Storage that never answers.
  vi.spyOn(stub.idb, 'open').mockReturnValueOnce({} as IDBOpenDBRequest)
  pick(new File(['1'], 'first.png'))
  await vi.advanceTimersByTimeAsync(29_000)
  expect(status.textContent).toBe('Opening…')
  await vi.advanceTimersByTimeAsync(1_000)
  expect(status.textContent).toBe('')
  expect(errors['open-error'].innerHTML).toContain('browser storage')
  expect(assign).not.toHaveBeenCalled()
})

test('“Opening…” goes after ten seconds, and never for a file that came later', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout'] })
  pick(new File(['1'], 'first.png'))
  await vi.waitUntil(() => assign.mock.calls.length)
  comeBack()
  expect(status.textContent).toBe('')
  vi.advanceTimersByTime(6_000)
  pick(new File(['2'], 'second.png'))
  await vi.waitUntil(() => assign.mock.calls.length > 1)
  vi.advanceTimersByTime(6_000)
  expect(status.textContent).toBe('Opening…')
  vi.advanceTimersByTime(4_000)
  expect(status.textContent).toBe('')
})

test('a file left for a day also goes when Back returns to the page', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: 0 })
  await files.put('old', new File(['1'], 'Old.fig'))
  vi.setSystemTime(86_400_001)
  comeBack()
  await vi.waitFor(async () => expect(await stored()).toEqual([]), { timeout: 10_000 })
})

test('a file whose editor never loaded is gone after a day, also for its own editor', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: 0 })
  await files.put('old', new File(['1'], 'Old.fig'))
  await files.put('older', new File(['1'], 'Older.fig'))
  vi.setSystemTime(86_400_000)
  await files.put('recent', new File(['2'], 'Recent.fig'))
  vi.setSystemTime(86_400_001)
  expect(await files.take('old')).toBeNull()
  expect(await stored()).toEqual(['Recent.fig'])
  expect((await files.take('recent'))?.name).toBe('Recent.fig')
})

test('Recent lists the saved designs, newest first, and again when Back returns to the page', async () => {
  const lists = () => main.children.filter(child => child.className === 'recent')
  const designs = createBrowserStore(stub.idb)
  const design = { bytes: new Uint8Array([1]), expectedRevision: 0 }
  expect(lists()).toHaveLength(0)
  await designs.save({ ...design, id: 'old 1', name: 'Older', job: 'flyer', updatedAt: 1_000 })
  comeBack()
  await vi.waitFor(() => expect(lists()).toHaveLength(1), { timeout: 10_000 })
  await designs.save({ ...design, id: 'new', name: '<b>Newer</b>', job: null, updatedAt: 90_000_000 })
  comeBack()
  await vi.waitFor(() => expect(lists()[0]?.children[1]?.children).toHaveLength(2), { timeout: 10_000 })
  expect(lists()).toHaveLength(1)
  // A report's picture leaves the designs' names out.
  expect(lists()[0]!.dataset).toHaveProperty('private')
  const [heading, list] = lists()[0]!.children
  expect(heading!.textContent).toBe('Recent')
  expect(list!.children.map(card => [card.href, ...card.children.map(line => line.textContent)])).toEqual([
    ['/editor/?doc=new', '<b>Newer</b>', expect.not.stringContaining('·')],
    ['/editor/?doc=old%201', 'Older', expect.stringMatching(/^Flyer · /)],
  ])
  vi.spyOn(console, 'error').mockImplementation(() => {})
  stub.failNextRead = new Error('Storage is off')
  comeBack()
  await vi.waitFor(() => expect(lists()).toHaveLength(0), { timeout: 10_000 })

  // Storage that never answers leaves no list of what may be gone by now either.
  comeBack()
  await vi.waitFor(() => expect(lists()).toHaveLength(1), { timeout: 10_000 })
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  stub.silentStore = 'meta'
  onTestFinished(() => { stub.silentStore = undefined })
  comeBack()
  await vi.advanceTimersByTimeAsync(29_000)
  expect(lists()).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(1_000)
  expect(lists()).toHaveLength(0)
})

test('a file that storage would hand over too late is still there for Retry', async () => {
  await files.put('key', new File(['1'], 'Poster.fig'))
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const open = stub.idb.open.bind(stub.idb)
  vi.spyOn(stub.idb, 'open').mockImplementationOnce((...args) => {
    const late = {} as { result: IDBDatabase; onsuccess(): void }
    setTimeout(() => {
      const opening = open(...args)
      opening.onsuccess = () => { late.result = opening.result; late.onsuccess() }
    }, 31_000)
    return late as unknown as IDBOpenDBRequest
  })
  const taken = expect(files.take('key')).rejects.toThrow('Storage didn’t answer.')
  await vi.advanceTimersByTimeAsync(32_000)
  await taken
  vi.useRealTimers()
  expect((await files.take('key'))?.name).toBe('Poster.fig')
})
