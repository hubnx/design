import { execFileSync } from 'node:child_process'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import { createDesignEditor } from '../engine/index.ts'
import { createAutosaveController } from '../storage/autosave.ts'
import { createBrowserStore } from '../storage/browser-store.ts'
import { createStubIndexedDB } from '../storage/stub-idb.ts'
import { handOver } from './hand-over.ts'

const key = 'hubnx-design:download-day'
const request = ['/count/download.txt', {
  method: 'HEAD', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true,
}]

function browser() {
  vi.stubEnv('PROD', true)
  vi.stubEnv('TZ', 'America/Los_Angeles')
  vi.useFakeTimers({ now: new Date('2027-01-02T07:59:59Z'), toFake: ['Date'] })
  const saved = new Map<string, string>()
  const getItem = vi.fn((name: string) => saved.get(name) ?? null)
  const setItem = vi.fn((name: string, value: string) => saved.set(name, value))
  const send = vi.fn<typeof fetch>(async () => new Response())
  vi.stubGlobal('localStorage', { getItem, setItem })
  vi.stubGlobal('fetch', send)
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('navigator', {})
  const click = vi.fn()
  vi.stubGlobal('document', { createElement: () => ({ click, remove() {} }), body: { append() {} } })
  return { saved, getItem, setItem, send, click }
}

function startAutosave() {
  const { editor } = createDesignEditor()
  const controller = createAutosaveController(editor, { store: createBrowserStore(createStubIndexedDB().idb) })
  controller.markReady()
  onTestFinished(() => { controller.dispose(); editor.dispose() })
  return controller
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const picture = () => handOver('<svg/>', 'image/svg+xml', 'private-name.svg')
const pdf = () => handOver('%PDF', 'application/pdf', 'another-name.pdf')

test('without an editor the first download each local day counts across formats with no query string', async () => {
  const { saved, setItem, send, click } = browser()
  await picture()
  expect(saved).toEqual(new Map([[key, '2027-01-01']]))
  expect(click).toHaveBeenCalledBefore(setItem)
  expect(setItem).toHaveBeenCalledBefore(send)
  expect(send.mock.calls).toEqual([request])
  await pdf()
  expect(send).toHaveBeenCalledOnce()
  vi.setSystemTime(new Date('2027-01-02T08:00:00Z'))
  await pdf()
  expect(saved).toEqual(new Map([[key, '2027-01-02']]))
  for (const [url] of send.mock.calls) expect(url).not.toContain('?')
  expect(send.mock.calls).toEqual([request, request])
})

test('with autosave running a download checks the day and counts just once', async () => {
  const { getItem, send } = browser()
  startAutosave()
  await picture()
  expect(getItem.mock.calls).toEqual([[key]])
  expect(send.mock.calls).toEqual([request])
})

test('with Web Locks the first download counts and the next one does not', async () => {
  const locks = navigator.locks
  const { send } = browser()
  vi.stubGlobal('navigator', { locks })
  // The handoff returns before the count finishes. Queue behind it on the same lock.
  await picture()
  await locks.request(key, async () => {})
  expect(send.mock.calls).toEqual([request])
  await pdf()
  await locks.request(key, async () => {})
  expect(send).toHaveBeenCalledOnce()
})

test('a tab waits for another tab’s first handoff and reads the day it wrote', async () => {
  const locks = navigator.locks
  const { saved, send, getItem } = browser()
  vi.stubGlobal('navigator', { locks })
  await locks.request(key, async () => {
    await picture()
    expect(getItem).not.toHaveBeenCalled()
    saved.set(key, '2027-01-01')
  })
  await locks.request(key, async () => expect(getItem).toHaveBeenCalledWith(key))
  expect(send).not.toHaveBeenCalled()
})

test.each([
  ['phone', () => vi.stubEnv('PHONE', 'true')],
  ['development', () => vi.stubEnv('PROD', false)],
  ['automation', () => vi.stubGlobal('navigator', { webdriver: true })],
  ['Global Privacy Control', () => vi.stubGlobal('navigator', { globalPrivacyControl: true })],
  ['Do Not Track', () => vi.stubGlobal('navigator', { doNotTrack: '1' })],
] as const)('%s skips storage and the request', async (_, block) => {
  const { getItem, saved, send } = browser()
  block()
  await picture()
  expect(getItem).not.toHaveBeenCalled()
  expect(saved.size).toBe(0)
  expect(send).not.toHaveBeenCalled()
  vi.stubEnv('PHONE', '').stubEnv('PROD', true).stubGlobal('navigator', { doNotTrack: '0' })
  await picture()
  expect(send.mock.calls).toEqual([request])
})

test.each(['getItem', 'setItem'] as const)('a blocked %s skips counting and leaves the download alone', async method => {
  const page = browser()
  page[method].mockImplementationOnce(() => { throw new DOMException('Denied') })
  expect(await picture()).toBe('Download started.')
  expect(page[method]).toHaveBeenCalledOnce()
  expect(page.saved.size).toBe(0)
  expect(page.send).not.toHaveBeenCalled()
  await picture()
  expect(page.send).toHaveBeenCalledOnce()
})

test.each(['throws', 'rejects'])('if fetch %s, the download still succeeds and the count is never retried that day', async failure => {
  const { send, saved } = browser()
  if (failure === 'throws') send.mockImplementationOnce(() => { throw new Error('offline') })
  else send.mockRejectedValueOnce(new Error('offline'))
  expect(await picture()).toBe('Download started.')
  await pdf()
  expect(saved.get(key)).toBe('2027-01-01')
  expect(send.mock.calls).toEqual([request])
})

test('three pages in one ZIP are one handoff and one count', async () => {
  const { click, send, getItem } = browser()
  const zip = execFileSync('python3', ['-c', `
import sys, zipfile
with zipfile.ZipFile(sys.stdout.buffer, 'w') as archive:
    for page in range(3):
        archive.writestr(f'{page}.svg', '<svg/>')
`], { timeout: 10_000 })
  await handOver(zip, 'application/zip', 'private.zip')
  expect(click).toHaveBeenCalledOnce()
  expect(getItem).toHaveBeenCalledOnce()
  expect(send.mock.calls).toEqual([request])
})

test('only a closed Save as file counts, skipping a snapshot, a canceled picker and a failed write', async () => {
  const { saved, send } = browser()
  const controller = startAutosave()
  await controller.saveNow()
  expect(controller.state.status).toBe('saved')
  const close = vi.fn(async () => {})
  window.showSaveFilePicker = vi.fn(async () => ({ createWritable: async () => ({ write: async () => {}, close }) }))
    .mockRejectedValueOnce(new DOMException('Canceled', 'AbortError'))
  expect(await controller.saveAsFile()).toBe(false)
  expect(controller.state.exportErrors).toEqual([])
  vi.spyOn(console, 'error').mockImplementation(() => {})
  close.mockRejectedValueOnce(new Error('Disk full'))
  expect(await controller.saveAsFile()).toBe(false)
  expect(close).toHaveBeenCalledOnce()
  expect(saved.size).toBe(0)
  expect(send).not.toHaveBeenCalled()
  expect(await controller.saveAsFile()).toBe(true)
  expect(close).toHaveBeenCalledTimes(2)
  expect(send.mock.calls).toEqual([request])
})
