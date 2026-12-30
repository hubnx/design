// @vitest-environment vue-client
// Rules: in the app every saved or shared file goes through @hubnx/phone, never <a download> or showSaveFilePicker;
// a closed phone sheet announces nothing, leaves the dialog open and leaves filesSaved unchanged;
// and design:downloaded fires once per file that was actually handed over.
import { createRenderer, nextTick } from 'vue'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import * as engine from '../engine/index.ts'
import { createAutosaveController } from '../storage/autosave.ts'
import { createBrowserStore } from '../storage/browser-store.ts'
import ClearingNotice from '../storage/ClearingNotice.vue'
import FileControls from '../storage/FileControls.vue'
import { createStubIndexedDB } from '../storage/stub-idb.ts'
import DownloadDialog from './DownloadDialog.vue'
import * as download from './download.ts'
import { handOver, shareFile } from './hand-over.ts'

const phoneState = vi.hoisted(() => ({
  phone: null as 'ios' | 'android' | null,
  save: vi.fn<(file: File) => Promise<boolean>>(),
  share: vi.fn<(what: { files?: File[] }) => Promise<boolean>>(),
}))

vi.mock('@hubnx/phone', () => ({
  kept: null,
  get phone() { return phoneState.phone },
  save: (file: File) => phoneState.save(file),
  share: (what: { files?: File[] }) => phoneState.share(what),
}))

afterEach(() => {
  phoneState.phone = null
  phoneState.save.mockReset()
  phoneState.share.mockReset()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

class Control extends EventTarget {
  [key: string]: unknown
  children: Control[] = []
  options: Control[] = []
  open = false
  returnValue = ''
  focus() {}
  showModal() { this.open = true }
  close(value = '') {
    this.open = false
    this.returnValue = value
    ;(this.onClose as (() => void) | undefined)?.()
  }
}

function textOf(node: Control): string {
  return ((node.text as string | undefined) ?? '') + node.children.map(textOf).join('')
}

function mountDialog() {
  const controls: Control[] = []
  let dialog!: Control
  let form!: Control
  const renderer = createRenderer<Control, Control>({
    createElement(tag) {
      const element = new Control()
      element.tag = tag
      controls.push(element)
      if (tag === 'dialog') dialog = element
      if (tag === 'form') form = element
      return element
    },
    patchProp(element, key, _, value) { element[key] = value },
    insert(child, parent, anchor) {
      if (child.tag === 'option') parent.options.push(child)
      const existing = parent.children.indexOf(child)
      if (existing >= 0) parent.children.splice(existing, 1)
      const at = anchor ? parent.children.indexOf(anchor) : -1
      if (at >= 0) parent.children.splice(at, 0, child)
      else parent.children.push(child)
      child.parent = parent
    },
    remove(child) {
      const parent = child.parent as Control | undefined
      if (!parent) return
      parent.children.splice(parent.children.indexOf(child), 1)
      child.parent = undefined
    },
    setElementText(element, text) { element.text = text },
    createText(text) { const node = new Control(); node.text = text; return node },
    createComment: () => new Control(),
    setText(node, text) { node.text = text },
    parentNode: node => (node?.parent as Control | null) ?? null,
    nextSibling(node) {
      const parent = node?.parent as Control | undefined
      return parent ? parent.children[parent.children.indexOf(node) + 1] ?? null : null
    },
  })
  const closed = vi.fn<(result: string) => void>()
  const app = renderer.createApp(DownloadDialog, { onClose: closed })
  const root = new Control()
  app.mount(root)
  onTestFinished(() => app.unmount())
  const footerButtons = () => controls.filter(c => c.tag === 'button' && (c.class === 'download' || c.class === 'button-secondary'))
  return {
    dialog,
    controls,
    closed,
    root,
    footerButtons,
    submit: () => (form.onSubmit as (event: Event) => Promise<void>)(new Event('submit')),
  }
}

function setupDialogFixture(data = new Uint8Array([1, 2, 3]), format: 'png' | 'jpg' = 'png') {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', { setItem: storage.set.bind(storage), getItem: storage.get.bind(storage) })
  const dispatchEvent = vi.fn()
  vi.stubGlobal('window', { dispatchEvent })
  const { editor } = engine.createDesignEditor()
  editor.state.documentName = 'Flyer'
  onTestFinished(() => editor.dispose())
  vi.spyOn(engine, 'useEditor').mockReturnValue(editor)
  vi.spyOn(engine, 'exportDesign').mockResolvedValue({
    data, mimeType: format === 'png' ? 'image/png' : 'image/jpeg', extension: format, warnings: [],
  })
  Object.assign(download.downloadChoices(0), { scale: 1, scope: 'page', transparent: false, prefs: { format, quality: 90, limit: 0 } })
  return { storage, dispatchEvent, editor }
}

test('handOver in a browser uses triggerBrowserDownload, fires design:downloaded once and returns Download started.', async () => {
  phoneState.phone = null
  const link = { href: '', download: '', click: vi.fn(), remove: vi.fn() }
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:browser')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.stubGlobal('document', { createElement: () => link, body: { append: vi.fn() } })
  const dispatchEvent = vi.fn()
  vi.stubGlobal('window', { dispatchEvent })

  const message = await handOver(new Uint8Array([9]), 'image/png', 'Poster.png')
  expect(message).toBe('Download started.')
  expect(phoneState.save).not.toHaveBeenCalled()
  expect(link.click).toHaveBeenCalledOnce()
  expect(dispatchEvent).toHaveBeenCalledOnce()
  expect((dispatchEvent.mock.calls[0]![0] as CustomEvent).detail).toEqual({ format: 'png' })
})

test.each([
  { platform: 'ios' as const, expected: 'Saved.' },
  { platform: 'android' as const, expected: 'Saved to Downloads.' },
])('handOver on $platform saves a File through @hubnx/phone, fires design:downloaded once and returns $expected', async ({ platform, expected }) => {
  phoneState.phone = platform
  phoneState.save.mockResolvedValueOnce(true)
  const trigger = vi.spyOn(download, 'triggerBrowserDownload')
  const dispatchEvent = vi.fn()
  vi.stubGlobal('window', { dispatchEvent })

  const message = await handOver(new Uint8Array([4, 5, 6]), 'image/png', 'Card.png')
  expect(message).toBe(expected)
  expect(trigger).not.toHaveBeenCalled()
  expect(phoneState.save).toHaveBeenCalledOnce()
  const file = phoneState.save.mock.calls[0]![0]!
  expect(file).toBeInstanceOf(File)
  expect(file.name).toBe('Card.png')
  expect(file.type).toBe('image/png')
  expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array([4, 5, 6]))
  expect(dispatchEvent).toHaveBeenCalledOnce()
  expect((dispatchEvent.mock.calls[0]![0] as CustomEvent).detail).toEqual({ format: 'png' })
})

test.each(['ios', 'android'] as const)('handOver on %s returns null without firing design:downloaded when save answers false (closed sheet or Android 8/9)', async platform => {
  phoneState.phone = platform
  phoneState.save.mockResolvedValueOnce(false)
  const dispatchEvent = vi.fn()
  vi.stubGlobal('window', { dispatchEvent })

  expect(await handOver(new Uint8Array([1]), 'image/png', 'Card.png')).toBeNull()
  expect(dispatchEvent).not.toHaveBeenCalled()
})

test.each(['ios', 'android'] as const)('handOver on %s throws a plain save error and logs on failure', async platform => {
  phoneState.phone = platform
  phoneState.save.mockRejectedValueOnce(new Error('disk full'))
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const dispatchEvent = vi.fn()
  vi.stubGlobal('window', { dispatchEvent })

  await expect(handOver(new Uint8Array([1]), 'image/png', 'Card.png')).rejects.toThrow('Couldn’t save the file. Try again.')
  expect(log).toHaveBeenCalledWith('design.download.failed', expect.any(Error))
  expect(dispatchEvent).not.toHaveBeenCalled()
})

test.each([
  { platform: null, labels: ['Download'] },
  { platform: 'ios' as const, labels: ['Save or share'] },
  { platform: 'android' as const, labels: ['Save', 'Share'] },
])('DownloadDialog shows $labels when phone is $platform', ({ platform, labels }) => {
  phoneState.phone = platform
  setupDialogFixture()
  const { footerButtons } = mountDialog()
  const buttons = footerButtons()
  expect(buttons.map(button => textOf(button))).toEqual(labels)
  expect(buttons[0]!.class).toBe('download')
  if (platform === 'android') expect(buttons[1]!.class).toBe('button-secondary')
})

test.each(['ios', 'android'] as const)('DownloadDialog on %s stays open and announces nothing when the sheet is closed', async platform => {
  phoneState.phone = platform
  phoneState.save.mockResolvedValueOnce(false)
  const { storage, dispatchEvent } = setupDialogFixture()
  const { dialog, closed, submit } = mountDialog()

  await submit()
  expect(dialog.open).toBe(true)
  expect(closed).not.toHaveBeenCalled()
  expect(storage.size).toBe(0)
  expect(dispatchEvent).not.toHaveBeenCalled()
})

test.each([
  { platform: 'ios' as const, announced: 'Saved.' },
  { platform: 'android' as const, announced: 'Saved to Downloads.' },
])('DownloadDialog on $platform closes with $announced after saving', async ({ platform, announced }) => {
  phoneState.phone = platform
  phoneState.save.mockResolvedValueOnce(true)
  const { dispatchEvent } = setupDialogFixture()
  const { dialog, closed, submit } = mountDialog()

  await submit()
  expect(dialog.open).toBe(false)
  expect(closed).toHaveBeenCalledExactlyOnceWith(announced)
  expect(dispatchEvent).toHaveBeenCalledOnce()
})

test('DownloadDialog Share on Android hands over one File with the right name and type, and handles errors', async () => {
  phoneState.phone = 'android'
  const payload = new Uint8Array([7, 8, 9])
  const { dispatchEvent, storage } = setupDialogFixture(payload, 'jpg')
  const { dialog, closed, footerButtons, root } = mountDialog()
  const shareButton = footerButtons()[1]!

  // Failure: shows error in dialog, stays open, saves no prefs and fires no event.
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  phoneState.share.mockRejectedValueOnce(new Error('no target'))
  await (shareButton.onClick as () => Promise<void>)()
  await nextTick()
  expect(dialog.open).toBe(true)
  expect(closed).not.toHaveBeenCalled()
  expect(storage.size).toBe(0)
  expect(dispatchEvent).not.toHaveBeenCalled()
  expect(textOf(root)).toContain('Couldn’t share the file. Try again.')
  expect(log).toHaveBeenCalledWith('design.share.failed', expect.any(Error))

  // Success: the Android bridge resolves true when the chooser opens and hands over one File with matching name, type and bytes.
  phoneState.share.mockResolvedValueOnce(true)
  await (shareButton.onClick as () => Promise<void>)()
  expect(phoneState.share).toHaveBeenCalledTimes(2)
  const { files } = phoneState.share.mock.calls[1]![0]!
  expect(files).toHaveLength(1)
  expect(files![0]!.name).toBe('Flyer.jpg')
  expect(files![0]!.type).toBe('image/jpeg')
  expect(new Uint8Array(await files![0]!.arrayBuffer())).toEqual(payload)
  expect(dispatchEvent).toHaveBeenCalledOnce()
  expect((dispatchEvent.mock.calls[0]![0] as CustomEvent).detail).toEqual({ format: 'jpg' })
  expect(dialog.open).toBe(false)
  expect(closed).toHaveBeenCalledExactlyOnceWith('')
})

test('DownloadDialog on Android announces Downloads when a saved export has warnings', async () => {
  phoneState.phone = 'android'
  phoneState.save.mockResolvedValueOnce(true)
  setupDialogFixture(new Uint8Array([1, 2, 3]), 'jpg')
  vi.mocked(engine.exportDesign).mockResolvedValueOnce({
    data: new Uint8Array([1, 2, 3]),
    mimeType: 'image/jpeg',
    extension: 'jpg',
    warnings: ['Quality was lowered to fit the size limit.'],
  })
  const { dialog, closed, root, submit } = mountDialog()

  await submit()
  await nextTick()
  expect(dialog.open).toBe(true)
  expect(closed).not.toHaveBeenCalled()
  expect(textOf(root)).toContain('Saved to Downloads with changes')
  expect(textOf(root)).toContain('Quality was lowered to fit the size limit.')
})

test('Android Back cannot close DownloadDialog during a slow native handover, so confirmation is not lost', async () => {
  phoneState.phone = 'android'
  const doc = new EventTarget()
  vi.stubGlobal('document', doc)
  setupDialogFixture()
  const exported = Promise.withResolvers<Awaited<ReturnType<typeof engine.exportDesign>>>()
  vi.mocked(engine.exportDesign).mockReturnValueOnce(exported.promise)
  const saveOpened = Promise.withResolvers<void>()
  const nativeSave = Promise.withResolvers<boolean>()
  phoneState.save.mockImplementationOnce(() => {
    saveOpened.resolve()
    return nativeSave.promise
  })

  const { dialog, closed, submit } = mountDialog()
  // Mirrors Android PageActivity CLOSE_TOPMOST: dispatch phone-back, and close the open dialog if not prevented.
  const androidBack = () => {
    const event = new Event('phone-back', { cancelable: true })
    if (doc.dispatchEvent(event) && dialog.open) dialog.close()
    return event.defaultPrevented
  }

  const running = submit()
  await nextTick()
  exported.resolve({ data: new Uint8Array([1, 2]), mimeType: 'image/png', extension: 'png', warnings: [] })
  await saveOpened.promise
  await nextTick()

  // During native handover, phone-back is prevented so the shell cannot call dialog.close() directly.
  expect(androidBack()).toBe(true)
  expect(dialog.open).toBe(true)
  expect(closed).not.toHaveBeenCalled()

  // When the slow save finishes, DownloadDialog delivers the Android destination announcement.
  nativeSave.resolve(true)
  await running
  expect(dialog.open).toBe(false)
  expect(closed).toHaveBeenCalledExactlyOnceWith('Saved to Downloads.')
})

test.each([
  { platform: 'ios' as const, announced: 'Saved.' },
  { platform: 'android' as const, announced: 'Saved to Downloads.' },
])('Save as file on $platform skips showSaveFilePicker, keeps filesSaved on cancel, and announces $announced on save', async ({ platform, announced }) => {
  phoneState.phone = platform
  const picker = vi.fn()
  const dispatchEvent = vi.fn()
  vi.stubGlobal('window', {
    location: { pathname: '/editor/', search: '' },
    history: { replaceState: vi.fn() },
    showSaveFilePicker: picker,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent,
  })
  const trigger = vi.spyOn(download, 'triggerBrowserDownload')
  const { editor } = engine.createDesignEditor()
  onTestFinished(() => editor.dispose())
  const store = createBrowserStore(createStubIndexedDB().idb)
  const controller = createAutosaveController(editor, { store, initialTitle: 'Poster' })
  onTestFinished(() => controller.dispose())
  controller.markReady({ title: 'Poster' })

  const announce = vi.fn()
  const controls: Control[] = []
  const renderer = createRenderer<Control, Control>({
    createElement(tag) { const el = new Control(); el.tag = tag; controls.push(el); return el },
    patchProp(el, key, _, val) { el[key] = val },
    setElementText(el, text) { el.text = text },
    createText(text) { const node = new Control(); node.text = text; return node },
    createComment: () => new Control(),
    setText(node, text) { node.text = text },
    insert(child, parent, anchor) {
      const existing = parent.children.indexOf(child)
      if (existing >= 0) parent.children.splice(existing, 1)
      const at = anchor ? parent.children.indexOf(anchor) : -1
      if (at >= 0) parent.children.splice(at, 0, child)
      else parent.children.push(child)
      child.parent = parent
    },
    remove(child) {
      const parent = child.parent as Control | undefined
      if (!parent) return
      parent.children.splice(parent.children.indexOf(child), 1)
      child.parent = undefined
    },
    parentNode: node => (node?.parent as Control | null) ?? null,
    nextSibling(node) {
      const parent = node?.parent as Control | undefined
      return parent ? parent.children[parent.children.indexOf(node) + 1] ?? null : null
    },
  })
  const app = renderer.createApp(FileControls, { storage: controller, canvasReady: true, onAnnounce: announce })
  app.mount(new Control())
  onTestFinished(() => app.unmount())
  const saveButton = controls.find(el => el.tag === 'button' && textOf(el) === 'Save as file')!

  // Closed sheet: filesSaved stays 0, nothing announced, no showSaveFilePicker or <a download>.
  phoneState.save.mockResolvedValueOnce(false)
  await (saveButton.onClick as () => Promise<void>)()
  expect(controller.state.filesSaved).toBe(0)
  expect(announce).not.toHaveBeenCalled()
  expect(picker).not.toHaveBeenCalled()
  expect(trigger).not.toHaveBeenCalled()
  expect(dispatchEvent).not.toHaveBeenCalled()

  // Saved: filesSaved increments to 1, announces platform wording, fires design:downloaded once.
  phoneState.save.mockResolvedValueOnce(true)
  await (saveButton.onClick as () => Promise<void>)()
  expect(controller.state.filesSaved).toBe(1)
  expect(announce).toHaveBeenCalledExactlyOnceWith(announced)
  expect(picker).not.toHaveBeenCalled()
  expect(trigger).not.toHaveBeenCalled()
  expect(dispatchEvent).toHaveBeenCalledOnce()
  expect((dispatchEvent.mock.calls[0]![0] as CustomEvent).detail).toEqual({ format: 'fig' })
  const savedFile = phoneState.save.mock.calls[1]![0]!
  expect(savedFile.name).toBe('Poster.fig')
  expect(savedFile.type).toBe('application/octet-stream')
})

test.each(['ios', 'android'] as const)('an edit followed by Save as file on %s still flushes on visibilitychange while the native save sheet is open', async platform => {
  phoneState.phone = platform
  const sheetOpened = Promise.withResolvers<void>()
  const sheet = Promise.withResolvers<boolean>()
  phoneState.save.mockImplementationOnce(() => {
    sheetOpened.resolve()
    return sheet.promise
  })

  const docListeners = new Map<string, Set<EventListener>>()
  const doc = {
    visibilityState: 'visible',
    addEventListener(type: string, fn: EventListener) { (docListeners.get(type) ?? docListeners.set(type, new Set()).get(type)!).add(fn) },
    removeEventListener(type: string, fn: EventListener) { docListeners.get(type)?.delete(fn) },
    hide() {
      doc.visibilityState = 'hidden'
      for (const fn of docListeners.get('visibilitychange') ?? []) fn(new Event('visibilitychange'))
    },
  }
  vi.stubGlobal('document', doc)
  vi.stubGlobal('window', {
    location: { pathname: '/editor/', search: '' },
    history: { replaceState: vi.fn() },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })

  const { editor } = engine.createDesignEditor()
  onTestFinished(() => editor.dispose())
  const store = createBrowserStore(createStubIndexedDB().idb)
  const controller = createAutosaveController(editor, { store, initialTitle: 'Poster', createId: () => 'doc-sheet' })
  onTestFinished(() => controller.dispose())
  controller.markReady({ title: 'Poster' })

  // Make an edit, then immediately tap Save as file before debounce expires.
  editor.graph.createNode('TEXT', editor.state.currentPageId, { text: 'Keep during sheet' })
  editor.state.sceneVersion++
  expect(controller.state.status).toBe('unsaved')

  const saving = controller.saveAsFile()
  await sheetOpened.promise

  // While the native save sheet is open, the phone hides the app.
  doc.hide()
  await vi.waitFor(async () => expect((await store.load('doc-sheet'))?.meta.revision).toBe(1), { timeout: 10_000 })
  expect(controller.state.status).toBe('saved')

  // Verify the saved bytes contain the edit made before Save as file.
  const reopened = engine.createDesignEditor().editor
  onTestFinished(() => reopened.dispose())
  await engine.openFigBytes(reopened, (await store.load('doc-sheet'))!.bytes)
  expect([...reopened.graph.nodes.values()].some(node => node.text === 'Keep during sheet')).toBe(true)

  sheet.resolve(true)
  expect(await saving).toBe(true)
  expect(controller.state.filesSaved).toBe(1)
})

test('DownloadDialog disables Cancel and blocks Escape once native handover starts, then re-enables on error', async () => {
  phoneState.phone = 'android'
  setupDialogFixture()
  const exported = Promise.withResolvers<Awaited<ReturnType<typeof engine.exportDesign>>>()
  vi.mocked(engine.exportDesign).mockReturnValueOnce(exported.promise)
  const saveOpened = Promise.withResolvers<void>()
  const nativeSave = Promise.withResolvers<boolean>()
  phoneState.save.mockImplementationOnce(() => {
    saveOpened.resolve()
    return nativeSave.promise
  })

  const { dialog, controls, closed, submit } = mountDialog()
  const cancelButton = controls.find(c => c.tag === 'button' && (textOf(c) === 'Close' || textOf(c) === 'Cancel'))!
  const running = submit()
  await nextTick()

  // While exportDesign is still running, Cancel remains enabled.
  expect(cancelButton.disabled).toBeFalsy()

  // Once exportDesign finishes and native handover begins, Cancel is disabled and Escape cannot close the dialog.
  exported.resolve({ data: new Uint8Array([1, 2]), mimeType: 'image/png', extension: 'png', warnings: [] })
  await saveOpened.promise
  await nextTick()
  expect(cancelButton.disabled).toBe(true)
  ;(dialog.onCancel as (event: Event) => void)(new Event('cancel', { cancelable: true }))
  expect(dialog.open).toBe(true)
  expect(closed).not.toHaveBeenCalled()

  // If the native save fails, the error shows and Close is enabled again.
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  nativeSave.reject(new Error('storage error'))
  await running
  await nextTick()
  expect(dialog.open).toBe(true)
  expect(cancelButton.disabled).toBeFalsy()
  expect(log).toHaveBeenCalledWith('design.download.failed', expect.any(Error))
})

test('handOver and shareFile wrap File constructor failures in plain save/share errors', async () => {
  phoneState.phone = 'android'
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('File', function BrokenFile() { throw new Error('raw file boom') })

  await expect(handOver(new Uint8Array([1]), 'image/png', 'Card.png')).rejects.toThrow('Couldn’t save the file. Try again.')
  expect(log).toHaveBeenCalledWith('design.download.failed', expect.any(Error))

  await expect(shareFile(new Uint8Array([1]), 'image/png', 'Card.png')).rejects.toThrow('Couldn’t share the file. Try again.')
  expect(log).toHaveBeenCalledWith('design.share.failed', expect.any(Error))
})

test('ClearingNotice announces “Saved to Downloads.” on Android after a successful save and stays silent on cancel', async () => {
  phoneState.phone = 'android'
  const storageData = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storageData.get(key) ?? null,
    setItem: (key: string, value: string) => { storageData.set(key, value) },
  })
  vi.stubGlobal('window', {
    location: { pathname: '/editor/', search: '' },
    history: { replaceState: vi.fn() },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })
  const { editor } = engine.createDesignEditor()
  onTestFinished(() => editor.dispose())
  const store = createBrowserStore(createStubIndexedDB().idb)
  const controller = createAutosaveController(editor, { store, initialTitle: 'Poster' })
  onTestFinished(() => controller.dispose())
  controller.markReady({ title: 'Poster' })
  controller.state.persistent = false

  const announce = vi.fn()
  const controls: Control[] = []
  const renderer = createRenderer<Control, Control>({
    createElement(tag) { const el = new Control(); el.tag = tag; controls.push(el); return el },
    patchProp(el, key, _, val) { el[key] = val },
    setElementText(el, text) { el.text = text },
    createText(text) { const node = new Control(); node.text = text; return node },
    createComment: () => new Control(),
    setText(node, text) { node.text = text },
    insert(child, parent, anchor) {
      const existing = parent.children.indexOf(child)
      if (existing >= 0) parent.children.splice(existing, 1)
      const at = anchor ? parent.children.indexOf(anchor) : -1
      if (at >= 0) parent.children.splice(at, 0, child)
      else parent.children.push(child)
      child.parent = parent
    },
    remove(child) {
      const parent = child.parent as Control | undefined
      if (!parent) return
      parent.children.splice(parent.children.indexOf(child), 1)
      child.parent = undefined
    },
    parentNode: node => (node?.parent as Control | null) ?? null,
    nextSibling(node) {
      const parent = node?.parent as Control | undefined
      return parent ? parent.children[parent.children.indexOf(node) + 1] ?? null : null
    },
  })
  const app = renderer.createApp(ClearingNotice, { storage: controller, onAnnounce: announce })
  app.mount(new Control())
  try {
    const saveButton = controls.find(el => el.tag === 'button' && textOf(el) === 'Save as file')!

    phoneState.save.mockResolvedValueOnce(false)
    await (saveButton.onClick as () => Promise<void>)()
    expect(announce).not.toHaveBeenCalled()

    phoneState.save.mockResolvedValueOnce(true)
    await (saveButton.onClick as () => Promise<void>)()
    expect(announce).toHaveBeenCalledExactlyOnceWith('Saved to Downloads.')
  } finally {
    app.unmount()
  }
})
