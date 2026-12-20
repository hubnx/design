import { errors } from 'playwright-core'
import { afterEach, expect, test, vi } from 'vitest'
import { reportTimeout, trackRequests, waitForTap } from './waits.ts'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function network() {
  vi.useFakeTimers()
  const page = { on: vi.fn() }
  const waitForQuiet = trackRequests(page, 'https://design.test')
  const [event, onRequest] = page.on.mock.calls[0]
  expect(event).toBe('request')
  const request = (url: string) => onRequest({ url: () => url })
  return { waitForQuiet, request }
}

test('each request restarts the quiet second and unfinished off-site calls appear in the next report', async () => {
  const { waitForQuiet, request } = network()
  const initial = waitForQuiet()
  vi.advanceTimersByTime(1_000)
  const first = await initial
  const measured = vi.fn()
  const next = waitForQuiet().then(measured)
  vi.advanceTimersByTime(900)
  request('https://design.test/font')
  vi.advanceTimersByTime(900)
  request('https://design.test.example/icon')
  await vi.advanceTimersByTimeAsync(999)
  expect(measured).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  await next
  expect(measured).toHaveBeenCalledWith(['https://design.test.example/icon'])
  expect(first).toEqual([])
  expect(vi.getTimerCount()).toBe(0)
})

test('requests cannot keep the check waiting beyond 15 seconds', async () => {
  const { waitForQuiet, request } = network()
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const result = waitForQuiet()
  for (let elapsed = 500; elapsed < 15_000; elapsed += 500) {
    vi.advanceTimersByTime(500)
    request('https://design.test/font')
  }
  expect(warn).not.toHaveBeenCalled()
  vi.advanceTimersByTime(500)
  await result
  expect(warn).toHaveBeenCalledWith('gate0.network_timeout')
  expect(vi.getTimerCount()).toBe(0)
})

test('only Playwright timeouts let a gesture report its unchanged state', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  reportTimeout(new errors.TimeoutError('tap'))
  expect(warn).toHaveBeenCalledWith('gate0.change_timeout', 'tap')
  expect(() => reportTimeout(new Error('broken predicate'))).toThrow('broken predicate')
})

test('a new selection waits for a fresh double-tap run, but editing the headline is ready immediately', async () => {
  vi.useFakeTimers()
  const state = { selectedIds: new Set(['headline']), editingTextId: null as string | null }
  vi.stubGlobal('window', { gate0: { editor: { state } } })
  const page = { waitForFunction: vi.fn().mockResolvedValue(undefined) }
  await waitForTap(page, ['frame'], { id: 'headline', nextTapAt: 500 })
  const [changed, before, options] = page.waitForFunction.mock.calls[0]
  expect(options.timeout).toBe(5_000)
  expect(changed(before)).toBe(false)
  state.editingTextId = 'headline'
  expect(changed(before)).toBe(true)
  state.editingTextId = null
  vi.advanceTimersByTime(500)
  expect(changed(before)).toBe(true)
})
