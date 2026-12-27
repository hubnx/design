// @vitest-environment vue-client
import { readFile } from 'node:fs/promises'
import { nextTick } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { createBrowserStore } from '../storage/browser-store.ts'
import { createDesignEditor, load, mountEditor, type Element } from '../../tests/helpers/mount-editor.ts'
import { createStubIndexedDB } from '../storage/stub-idb.ts'
import { loadOurFont } from '../engine/fonts.ts'
import * as download from '../download/download.ts'
import { exportDesign, serializeDocument } from '../engine/index.ts'

async function openFlyer() {
  const engine = await vi.importActual<typeof import('../engine/index.ts')>('../engine/index.ts')
  const design = engine.createDesignEditor()
  vi.stubGlobal('fetch', async (url: string) => new Response(await readFile('public' + decodeURIComponent(url))))
  createDesignEditor.mockReturnValue(design)
  load.mockImplementation(engine.loadTemplateIntoGraph)
  const shell = mountEditor('?template=flyer/bake-sale-flyer')
  const fit = vi.spyOn(design.editor, 'zoomToFit')
  shell.ready()
  await vi.waitFor(() => expect(fit).toHaveBeenCalled(), { timeout: 10_000 })
  const name = (node: Element) => String(node['aria-label'] ?? shell.text(node)).trim()
  const button = (label: string) => shell.byTag('button').find(node => name(node) === label)!
  const press = async (label: string) => {
    await (button(label).onClick as () => void | Promise<void>)()
    await nextTick()
  }
  // Find stays mounted while closed. Download is mounted only while open.
  const findDialog = shell.byTag('dialog')[0]!
  const expectOnlyClosedFind = () => {
    expect(shell.byTag('dialog')).toEqual([findDialog])
    expect(findDialog['aria-labelledby']).toBe('find-title')
    expect(findDialog.open).toBeFalsy()
  }
  return { ...shell, ...design, engine, name, button, press, findDialog, expectOnlyClosedFind }
}

test('the flyer loads its variable Caveat font from disk', async () => {
  await openFlyer()
  const bytes = await loadOurFont('Caveat', 'Regular')
  expect(bytes?.byteLength).toBeGreaterThan(0)
})

function typeIn(field: Element, value: string) {
  Object.assign(field, { value, selectionStart: value.length })
  ;(field.onInput as (event: object) => void)({ target: field, inputType: 'insertText' })
}

test.each(['Control+S', 'Meta+S', 'pagehide', 'visibilitychange'])('%s saves the focused field before change or blur', async trigger => {
  vi.stubGlobal('indexedDB', createStubIndexedDB().idb)
  const doc = Object.assign(new EventTarget(), { visibilityState: 'hidden' })
  vi.stubGlobal('document', doc)
  const { byTag, press, graph, page, editor, engine, error: announcement } = await openFlyer()
  await press('Text')
  const field = byTag('textarea').find(node => node.value === 'Bake Sale')!
  const layer = graph.flattenTree(page.id).find(({ node }) => node.name === 'Headline')!.node
  const word = graph.createVariable('Headline', 'STRING', graph.createCollection('Brand').id, layer.text)
  editor.bindVariable(layer.id, 'text', word.id)
  vi.mocked(serializeDocument).mockClear().mockImplementationOnce(engine.serializeDocument)
  ;(field.onFocus as () => void)()
  typeIn(field, 'Market')
  typeIn(field, 'Market day')
  if (trigger === 'pagehide') window.dispatchEvent(new Event(trigger))
  else if (trigger === 'visibilitychange') doc.dispatchEvent(new Event(trigger))
  else {
    const event = Object.assign(new Event('keydown'), { key: 's', ctrlKey: trigger === 'Control+S', metaKey: trigger === 'Meta+S' })
    Object.defineProperty(event, 'target', { value: { closest: () => null } })
    window.dispatchEvent(event)
  }
  await nextTick()
  expect(serializeDocument).toHaveBeenCalledExactlyOnceWith(editor)
  await vi.waitFor(() => expect(announcement()).toBe('Saved'), { timeout: 10_000 })
  const store = createBrowserStore()
  const saved = await store.load((await store.list())[0]!.id)
  const reopened = engine.createDesignEditor().editor
  onTestFinished(() => reopened.dispose())
  await engine.openFigBytes(reopened, saved!.bytes)
  expect(reopened.graph.getNode(layer.id)?.text).toBe('Market day')
  await press('Undo Edit text')
  expect(layer).toMatchObject({ text: 'Bake Sale', boundVariables: { text: word.id } })
})

test('Retry announces the same Save as file failure again', async () => {
  const { press, error, live, tree } = await openFlyer()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  window.showSaveFilePicker = async () => { throw new Error('picker unavailable') }
  await press('Save as file')
  expect(error()).toContain('Couldn’t open the save dialog for')
  const first = tree(live()[0]).find(node => node.text === error())!
  expect(first).toBeDefined()
  await press('Retry')
  expect(error()).toContain('Couldn’t open the save dialog for')
  expect(tree(live()[0]).includes(first)).toBe(false)
})

test('Tab follows the header, skipping disabled history buttons until an editable template field changes', async () => {
  const { tree, name, byTag, press, graph, page, text, live, button, findDialog, expectOnlyClosedFind } = await openFlyer()
  const tabOrder = () => {
    const header = tree(byTag('header')[0])
    expect(header.some(node => node.tabindex != null)).toBe(false)
    expectOnlyClosedFind()
    const closed = new Set(tree(findDialog))
    return header.filter(node => ['a', 'button', 'input'].includes(String(node.tag)) &&
      !node.disabled && node.hidden == null && !closed.has(node)).map(name)
  }
  const beforeHistory = ['hubnx Design', 'Design title', 'Open', 'Save as file', 'Easy', 'Designer']
  const afterHistory = ['Find and replace', 'Accessibility check', 'Download', 'Feedback']
  expect(tabOrder()).toEqual([...beforeHistory, ...afterHistory])
  await press('Text')
  const headline = byTag('textarea').find(field => field.value === 'Bake Sale')!
  expect(text(headline.parent as Element)).toContain('Headline')
  const layer = graph.flattenTree(page.id).find(({ node }) => node.name === 'Headline')!.node
  typeIn(headline, 'Sunday market')
  await nextTick()
  expect(layer.text).toBe('Sunday market')
  expect(tabOrder()).toEqual([...beforeHistory, 'Undo Edit text', ...afterHistory])
  expect(text(live()[0])).toContain('Unsaved changes')
  vi.stubGlobal('document', { activeElement: button('Undo Edit text') })
  await press('Undo Edit text')
  expect(button('Redo Edit text').focus).toHaveBeenCalledOnce()
  expect(tabOrder()).toEqual([...beforeHistory, 'Redo Edit text', ...afterHistory])
  expect(headline.value).toBe('Bake Sale')
})

test('every button has a name and Escape in Download closes the modal and restores focus', async () => {
  const { byTag, tree, text, name, button, press, live, expectOnlyClosedFind } = await openFlyer()
  vi.stubGlobal('localStorage', { getItem: () => null })
  const body = {}
  vi.stubGlobal('document', { body, activeElement: body })
  const opener = button('Download')
  await press('Text')
  await press('Download')
  const dialog = byTag('dialog').find(node => node.open)!
  expect(dialog).toMatchObject({ role: 'dialog', 'aria-modal': 'true', open: true })
  expect(text(byTag('h2').find(h => h.id === dialog['aria-labelledby']))).toBe('Download')
  expect(byTag('select')[0].autofocus).toBeDefined()
  for (const control of byTag('button')) expect(name(control)).not.toBe('')
  for (const tag of ['input', 'textarea', 'select']) {
    for (const field of byTag(tag)) {
      if (!field['aria-label']) expect(field.parent).toMatchObject({ tag: 'label' })
    }
  }
  expect(live()).toHaveLength(1)
  expect(tree(dialog)).toContain(live()[0])
  vi.mocked(exportDesign).mockRejectedValueOnce(new Error('Missing picture'))
  await (byTag('form')[0].onSubmit as (event: Event) => Promise<void>)(new Event('submit'))
  await nextTick()
  expect(text(live()[0]).trim()).toBe('Missing picture')
  // Escape dispatches the native dialog cancel event.
  ;(dialog.onCancel as (event: Event) => void)(new Event('cancel', { cancelable: true }))
  await nextTick()
  expect(dialog.open).toBe(false)
  expectOnlyClosedFind()
  expect(opener.focus).toHaveBeenCalledOnce()
  expect(live()).toHaveLength(1)
})

test('Download and Save as file announce their results from the editor', async () => {
  const { press, byTag, live, text, expectOnlyClosedFind } = await openFlyer()
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() })
  const body = {}
  vi.stubGlobal('document', { body, activeElement: body })
  const send = vi.spyOn(download, 'triggerBrowserDownload').mockImplementation(() => {})
  const data = new Uint8Array([1])
  vi.mocked(exportDesign).mockResolvedValueOnce({ data, extension: 'png', mimeType: 'image/png', warnings: [] })
  await press('Download')
  await (byTag('form')[0].onSubmit as (event: Event) => Promise<void>)(new Event('submit'))
  await nextTick()
  expect(send).toHaveBeenCalledWith(data, 'image/png', expect.stringMatching(/\.png$/))
  expectOnlyClosedFind()
  await vi.waitFor(() => expect(text(live()[0])).toContain('Download started.'), { timeout: 10_000 })
  const write = vi.fn()
  window.showSaveFilePicker = async () => ({ createWritable: async () => ({ write, close: vi.fn() }) })
  vi.mocked(serializeDocument).mockResolvedValueOnce(data)
  await press('Save as file')
  expect(write).toHaveBeenCalledWith(data)
  expect(text(live()[0])).toContain('File saved.')
})

// What the picture leaves out, web-parts tests in a browser. Here: the design shows nowhere outside such a place.
test('a report’s picture leaves out the title, the words and the names of a design', async () => {
  const { graph, page, tree, text, press, byTag, name } = await openFlyer()
  graph.updateNode(page.id, { name: 'Own page' })
  for (const { node } of graph.flattenTree(page.id)) {
    graph.updateNode(node.id, node.type === 'TEXT' ? { name: 'Own layer', text: 'Own words' } : { name: 'Own layer' })
  }
  typeIn(byTag('input').find(field => field['aria-label'] === 'Design title')!, 'Own title')
  await nextTick()
  const isLeftOut = (node?: Element): boolean => !!node && ('data-private' in node || isLeftOut(node.parent as Element | undefined))
  const own = () => tree().filter(node => /^Own /.test(String(node.value ?? node.text ?? '').trim()))
  for (const [open, shows] of [['Text', 'Own words'], ['Layers', 'Own layer'], ['Find and replace', 'Own title'], ['Accessibility check', 'Own title'], ['Designer', 'Own page']]) {
    await press(open!)
    await nextTick()
    expect(own().map(node => String(node.value ?? text(node)).trim()), open).toContain(shows)
    expect(own().filter(node => !isLeftOut(node)).map(name), open).toEqual([])
  }
})
