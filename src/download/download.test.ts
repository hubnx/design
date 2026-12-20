import { afterEach, expect, test, vi } from 'vitest'
import { buildDownloadFileName, downloadChoices, loadDownloadPrefs, saveDownloadPrefs, triggerBrowserDownload } from './download.ts'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('unsafe filename characters are stripped and empty names fall back to design', () => {
  expect(buildDownloadFileName('  Été<>:"/\\|?*\n.  ', 'jpg')).toBe('Été.jpg')
  expect(buildDownloadFileName(' /.* ', 'png')).toBe('design.png')
  expect(buildDownloadFileName('', 'pdf')).toBe('design.pdf')
})

test.each(['png', 'jpg', 'webp'] as const)('only scaled %s files include the scale', format => {
  expect(buildDownloadFileName('Poster', format, 1)).toBe(`Poster.${format}`)
  for (const scale of [2, 3]) {
    expect(buildDownloadFileName('Poster', format, scale)).toBe(`Poster@${scale}x.${format}`)
  }
})

test.each(['svg', 'pdf', 'fig'] as const)('%s never includes a scale', format => {
  expect(buildDownloadFileName('Poster', format, 2)).toBe(`Poster.${format}`)
})

test('format and quality survive a session, corrupt preferences restore the defaults', () => {
  const storage = new Map()
  vi.stubGlobal('localStorage', { setItem: storage.set.bind(storage), getItem: storage.get.bind(storage) })
  const defaults = { format: 'png', quality: 90 }
  expect(loadDownloadPrefs()).toEqual(defaults)
  saveDownloadPrefs({ format: 'webp', quality: 72 })
  expect(loadDownloadPrefs()).toEqual({ format: 'webp', quality: 72 })
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  storage.set('hubnx-design:download-prefs', '{')
  expect(loadDownloadPrefs()).toEqual(defaults)
  expect(warn).toHaveBeenCalledOnce()
  storage.set('hubnx-design:download-prefs', '{"format":["png"],"quality":72}')
  expect(loadDownloadPrefs()).toEqual(defaults)
  storage.set('hubnx-design:download-prefs', '{"format":"zip","quality":200}')
  expect(loadDownloadPrefs()).toEqual(defaults)
})

test('closing without a download keeps choices until the session ends or the selection disappears', () => {
  vi.stubGlobal('localStorage', { getItem: () => null })
  const choices = { scope: 'selection', scale: 3, transparent: true, prefs: { format: 'jpg', quality: 76 } }
  Object.assign(downloadChoices(1), choices)
  expect(downloadChoices(1)).toEqual(choices)
  expect(downloadChoices(0)).toEqual({ ...choices, scope: 'page' })
})

test('blocked storage does not block downloads', () => {
  vi.stubGlobal('localStorage', undefined)
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  saveDownloadPrefs({ format: 'jpg', quality: 80 })
  expect(loadDownloadPrefs()).toEqual({ format: 'png', quality: 90 })
  expect(warn).toHaveBeenCalledTimes(2)
})

test('a browser download sends only the format and cleans up its link and URL', async () => {
  vi.useFakeTimers()
  const link = { href: '', download: '', click: vi.fn(), remove: vi.fn() }
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
  const revoke = vi.spyOn(URL, 'revokeObjectURL')
  vi.stubGlobal('document', { createElement: () => link, body: { append: vi.fn() } })
  const dispatchEvent = vi.fn()
  vi.stubGlobal('window', { dispatchEvent })
  triggerBrowserDownload('<svg/>', 'image/svg+xml', 'My.private.design.svg')
  const blob = create.mock.calls[0][0] as Blob
  expect(blob.type).toBe('image/svg+xml')
  expect(await blob.text()).toBe('<svg/>')
  expect(link.download).toBe('My.private.design.svg')
  expect(link.href).toBe('blob:test')
  expect(link.click).toHaveBeenCalledOnce()
  expect(link.remove).toHaveBeenCalledOnce()
  vi.runAllTimers()
  expect(revoke).toHaveBeenCalledWith('blob:test')
  expect(dispatchEvent).toHaveBeenCalledOnce()
  const event = dispatchEvent.mock.calls[0][0]
  expect(event.type).toBe('design:downloaded')
  expect(event.detail).toEqual({ format: 'svg' })
})

test('a failed click cleans up without counting a download', () => {
  vi.useFakeTimers()
  const link = { click() { throw new Error('blocked') }, remove: vi.fn() }
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const revoke = vi.spyOn(URL, 'revokeObjectURL')
  vi.stubGlobal('document', { createElement: () => link, body: { append: vi.fn() } })
  const dispatchEvent = vi.fn()
  vi.stubGlobal('window', { dispatchEvent })
  expect(() => triggerBrowserDownload(new Uint8Array([1]), 'image/png', 'design.png')).toThrow(/download settings/)
  expect(dispatchEvent).not.toHaveBeenCalled()
  expect(log).toHaveBeenCalledOnce()
  expect(link.remove).toHaveBeenCalledOnce()
  vi.runAllTimers()
  expect(revoke).toHaveBeenCalledOnce()
})
