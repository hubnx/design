// @vitest-environment vue-client
import { createRenderer, nextTick } from 'vue'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import * as engine from '../engine/index.ts'
import DownloadDialog from './DownloadDialog.vue'
import * as download from './download.ts'

const { buildDownloadFileName, downloadChoices, loadDownloadPrefs, saveDownloadPrefs } = download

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
  const defaults = { format: 'png', quality: 90, limit: 0 }
  expect(loadDownloadPrefs()).toEqual(defaults)
  saveDownloadPrefs({ format: 'webp', quality: 72, limit: 0 })
  expect(loadDownloadPrefs()).toEqual({ format: 'webp', quality: 72, limit: 0 })
  storage.set('hubnx-design:download-prefs', '{"format":"jpg","quality":75}')
  expect(loadDownloadPrefs()).toEqual({ format: 'jpg', quality: 75, limit: 0 })
  storage.set('hubnx-design:download-prefs', '{"format":"jpg","quality":75,"limit":123}')
  expect(loadDownloadPrefs()).toEqual({ format: 'jpg', quality: 75, limit: 0 })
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
  const choices = { scope: 'selection', scale: 3, transparent: true, prefs: { format: 'jpg', quality: 76, limit: 0 } }
  Object.assign(downloadChoices(1), choices)
  expect(downloadChoices(1)).toEqual(choices)
  expect(downloadChoices(0)).toEqual({ ...choices, scope: 'page' })
})

test('blocked storage does not block downloads', () => {
  vi.stubGlobal('localStorage', undefined)
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  saveDownloadPrefs({ format: 'jpg', quality: 80, limit: 0 })
  expect(loadDownloadPrefs()).toEqual({ format: 'png', quality: 90, limit: 0 })
  expect(warn).toHaveBeenCalledTimes(2)
})

// Keep Vue's select change and form submit handlers active without a browser.
class Control extends EventTarget {
  [key: string]: unknown
  options: Control[] = []
  open = false
  focus() {}
  showModal() { this.open = true }
  close() { this.open = false }
}

function mountDialog() {
  const selects: Control[] = []
  const controls: Control[] = []
  const form = new Control()
  const renderer = createRenderer<Control, Control>({
    createElement(tag) {
      if (tag === 'form') return form
      const element = new Control()
      element.tag = tag
      controls.push(element)
      if (tag === 'select') selects.push(element)
      return element
    },
    patchProp(element, key, _, value) { element[key] = value },
    insert(child, parent) { if (child.tag === 'option') parent.options.push(child) },
    setElementText(element, text) { element.text = text },
    createText: () => new Control(), createComment: () => new Control(),
    setText() {}, remove() {}, parentNode: () => null, nextSibling: () => null,
  })
  const app = renderer.createApp(DownloadDialog)
  app.mount(new Control())
  onTestFinished(() => app.unmount())
  return { controls, selects, submit: () => (form.onSubmit as (event: Event) => Promise<void>)(new Event('submit')) }
}

test('changing scale updates the same live dimensions output', async () => {
  vi.stubGlobal('localStorage', { getItem: () => null })
  const { editor, graph, page } = engine.createDesignEditor()
  onTestFinished(() => editor.dispose())
  graph.createNode('FRAME', page.id, { width: 400, height: 300 })
  vi.spyOn(engine, 'useEditor').mockReturnValue(editor)
  Object.assign(downloadChoices(0), { scale: 1, prefs: { format: 'png', quality: 90, limit: 0 } })
  const { controls } = mountDialog()
  await vi.waitFor(() => expect(controls.some(control => control.text === '400 × 300 px')).toBe(true), { timeout: 10_000 })
  const output = controls.find(control => control.tag === 'output')
  expect(output?.text).toBe('400 × 300 px')
  controls.find(control => control.name === 'scale' && control.value === 2)!.dispatchEvent(new Event('change'))
  await nextTick()
  expect(output?.text).toBe('800 × 600 px')
})

test.each([
  { format: 'jpg', limit: 500_000 },
  { format: 'webp', limit: 500_000 },
  { format: 'webp', limit: 0 },
  { format: 'png', limit: 500_000 },
] as const)('$format with limit $limit only offers and applies a cap when quality can change', async ({ format, limit }) => {
  const storage = new Map()
  vi.stubGlobal('localStorage', { setItem: storage.set.bind(storage), getItem: storage.get.bind(storage) })
  const { editor } = engine.createDesignEditor()
  vi.spyOn(engine, 'useEditor').mockReturnValue(editor)
  const exportDesign = vi.spyOn(engine, 'exportDesign').mockResolvedValue({
    data: new Uint8Array(), mimeType: 'image/' + format, extension: format, warnings: [],
  })
  vi.spyOn(download, 'triggerBrowserDownload').mockImplementation(() => {})
  downloadChoices(0).prefs = { format, quality: 90, limit: format === 'png' ? limit : 0 }
  const { selects, submit } = mountDialog()
  if (format === 'png') {
    expect(selects).toHaveLength(1)
  } else {
    const select = selects[1]
    expect(select.options.map(option => option.text)).toEqual(['No limit', '200 KB', '500 KB', '1 MB', '2 MB', '5 MB'])
    expect(select.selectedIndex).toBe(0)
    if (limit) {
      select.options[2].selected = true
      select.dispatchEvent(new Event('change'))
    }
  }
  expect(storage.size).toBe(0)
  await submit()
  expect(exportDesign).toHaveBeenCalledWith(editor, expect.objectContaining({
    format, maxBytes: format === 'png' ? undefined : limit || undefined,
  }))
  expect(download.triggerBrowserDownload).toHaveBeenCalledOnce()
  expect(loadDownloadPrefs()).toEqual({ format, quality: 90, limit })
})

test('a browser download sends only the format and cleans up its link and URL', async () => {
  vi.useFakeTimers()
  const link = { href: '', download: '', click: vi.fn(), remove: vi.fn() }
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
  const revoke = vi.spyOn(URL, 'revokeObjectURL')
  vi.stubGlobal('document', { createElement: () => link, body: { append: vi.fn() } })
  const dispatchEvent = vi.fn()
  vi.stubGlobal('window', { dispatchEvent })
  download.triggerBrowserDownload('<svg/>', 'image/svg+xml', 'My.private.design.svg')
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
  expect(() => download.triggerBrowserDownload(new Uint8Array([1]), 'image/png', 'design.png')).toThrow(/download settings/)
  expect(dispatchEvent).not.toHaveBeenCalled()
  expect(log).toHaveBeenCalledOnce()
  expect(link.remove).toHaveBeenCalledOnce()
  vi.runAllTimers()
  expect(revoke).toHaveBeenCalledOnce()
})
