import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { parsePage } from '../tests/helpers/site-pages.ts'
import { parseEditorLaunch } from './editor/route.ts'
import { createDesignEditor, serializeDocument } from './engine/index.ts'
import { CANNOT_OPEN_FILE, OPEN_FILE_ACCEPT } from './open-formats.ts'
import { createPendingFileStore } from './pending-file.ts'
import { createAutosaveController } from './storage/autosave.ts'
import { createBrowserStore } from './storage/browser-store.ts'
import { createStubIndexedDB } from './storage/stub-idb.ts'

const assign = vi.fn<(url: string) => void>()
const { idb } = createStubIndexedDB()
const button = new EventTarget()
const picker = Object.assign(new EventTarget(), { click: vi.fn(), files: [] as File[], accept: '' })
let page: Document

beforeAll(async () => {
  page = parsePage(readFileSync('open-figma-file/index.html', 'utf8'))
  expect(page.getElementsByTagName('script')[0].getAttribute('src')).toBe('/src/pages/open-file.ts')
  const main = page.getElementsByTagName('main')[0]
  expect(main.getAttribute('class')?.split(' ')).toContain('start')
  const zone = main.getElementsByClassName('drop-zone')[0]
  expect(zone.getElementsByTagName('button')[0].textContent).toBe('Open')
  expect(zone.getElementsByTagName('input')[0].getAttribute('type')).toBe('file')
  // The Node DOM has neither innerHTML nor events. Keep the alert's text in sync as a browser does.
  const alert = page.getElementById('open-error')!
  Object.defineProperty(alert, 'innerHTML', { set(html: string) {
    alert.textContent = parsePage(`<div>${html}</div>`).documentElement.textContent
  } })
  vi.stubGlobal('indexedDB', idb)
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { assign }, stop: vi.fn() }))
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    querySelector: (selector: string) => selector === 'main.start .drop-zone'
      ? { dataset: {}, querySelector: (tag: 'input' | 'button') => ({ input: picker, button })[tag] } : null,
    getElementById: (id: string) => page.getElementById(id),
  }))
  await import('./pages/open-file.ts')
})
afterAll(() => { vi.unstubAllGlobals() })

function bring(way: string, files: File[]) {
  if (way === 'choose') {
    button.dispatchEvent(new Event('click'))
    expect(picker.click).toHaveBeenCalledOnce()
    picker.click.mockClear()
    expect(picker.accept).toBe(OPEN_FILE_ACCEPT)
    picker.files = files
    picker.dispatchEvent(new Event('change'))
  } else {
    const data = { types: ['Files'], files }
    const event = Object.assign(new Event(way, { cancelable: true }), way === 'drop' ? { dataTransfer: data } : { clipboardData: data })
    expect(window.dispatchEvent(event)).toBe(false)
  }
}

test.each(['choose', 'drop', 'paste'])('%s opens just the first .fig in the editor and rejects unsupported files like Start', async way => {
  const source = createDesignEditor()
  source.graph.createNode('TEXT', source.page.id, { text: way })
  const file = new File([new Uint8Array(await serializeDocument(source.editor))], 'Plan.fig')
  const unsupported = new File(['notes'], 'Notes.txt')
  for (const files of [[file], [file, unsupported]]) {
    assign.mockClear()
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    bring(way, [unsupported])
    expect(page.getElementById('open-error')!.textContent?.trim()).toBe(CANNOT_OPEN_FILE)
    expect(assign).not.toHaveBeenCalled()
    log.mockRestore()

    bring(way, files)
    expect(page.getElementById('open-error')!.textContent).toBe('')
    expect(page.getElementById('open-status')!.textContent).toBe('Opening…')
    await vi.waitFor(() => expect(assign).toHaveBeenCalledOnce(), { timeout: 10_000 })
    const url = new URL(assign.mock.lastCall![0], 'https://design.hubnx.com')
    const launch = parseEditorLaunch(url.search)
    if (launch.kind !== 'import') throw new Error('Expected a file import')
    expect(url.href).toBe('https://design.hubnx.com/editor/?import=' + launch.key)
    const pending = createPendingFileStore()
    const arrived = await pending.take(launch.key)
    expect(arrived?.name).toBe(file.name)
    expect(await pending.take(launch.key)).toBeNull()
    const { editor } = createDesignEditor()
    const storage = createAutosaveController(editor, { store: createBrowserStore(idb) })
    storage.markFailed()
    expect(await storage.openFile(arrived!)).toBe(true)
    expect(editor.graph.getChildren(editor.state.currentPageId)[0].text).toBe(way)
    storage.dispose()
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    expect(page.getElementById('open-status')!.textContent).toBe('')
  }
})
