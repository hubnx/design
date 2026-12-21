// @vitest-environment vue-client
import { readFile } from 'node:fs/promises'
import { nextTick } from 'vue'
import { expect, test, vi } from 'vitest'
import { createDesignEditor, load, mountEditor, type Element } from '../../tests/helpers/mount-editor.ts'
import * as download from '../download/download.ts'
import { exportDesign, serializeDocument } from '../engine/index.ts'

async function openFlyer() {
  const engine = await vi.importActual<typeof import('../engine/index.ts')>('../engine/index.ts')
  const design = engine.createDesignEditor()
  vi.stubGlobal('fetch', async (url: string) => new Response(await readFile('public' + url)))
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
  return { ...shell, ...design, name, button, press }
}

test('Tab follows the header, skipping disabled history buttons until an editable template field changes', async () => {
  const { tree, name, byTag, press, graph, page, text, live, button } = await openFlyer()
  const tabOrder = () => {
    const header = tree(byTag('header')[0])
    expect(header.some(node => node.tabindex != null)).toBe(false)
    return header.filter(node => ['a', 'button', 'input'].includes(String(node.tag)) &&
      !node.disabled && node.hidden == null).map(name)
  }
  const file = ['Design title', 'Open', 'Save as file', 'Download']
  expect(tabOrder()).toEqual(['hubnx Design', ...file])
  await press('Text')
  const headline = byTag('textarea').find(field => field.value === 'Bake Sale')!
  expect(text(headline.parent as Element)).toContain('Headline')
  const layer = graph.flattenTree(page.id).find(({ node }) => node.name === 'Headline')!.node
  ;(headline.onChange as (event: { target: { value: string } }) => void)({ target: { value: 'Sunday market' } })
  await nextTick()
  expect(layer.text).toBe('Sunday market')
  expect(tabOrder()).toEqual(['hubnx Design', 'Undo Edit text', ...file])
  expect(text(live()[0])).toContain('Unsaved changes')
  vi.stubGlobal('document', { activeElement: button('Undo Edit text') })
  await press('Undo Edit text')
  expect(button('Redo Edit text').focus).toHaveBeenCalledOnce()
  expect(tabOrder()).toEqual(['hubnx Design', 'Redo Edit text', ...file])
  expect(headline.value).toBe('Bake Sale')
})

test('every button has a name and Escape in Download closes the modal and restores focus', async () => {
  const { byTag, tree, text, name, button, press, live } = await openFlyer()
  vi.stubGlobal('localStorage', { getItem: () => null })
  const body = {}
  vi.stubGlobal('document', { body, activeElement: body })
  const opener = button('Download')
  await press('Text')
  await press('Download')
  const dialog = byTag('dialog')[0]!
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
  expect(text(live()[0])).toContain('Missing picture')
  // Escape dispatches the native dialog cancel event.
  ;(dialog.onCancel as (event: Event) => void)(new Event('cancel', { cancelable: true }))
  await nextTick()
  expect(dialog.open).toBe(false)
  expect(byTag('dialog')).toHaveLength(0)
  expect(opener.focus).toHaveBeenCalledOnce()
  expect(live()).toHaveLength(1)
})

test('Download and Save as file announce their results from the editor', async () => {
  const { press, byTag, live, text } = await openFlyer()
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
  expect(byTag('dialog')).toHaveLength(0)
  await vi.waitFor(() => expect(text(live()[0])).toContain('Download started.'), { timeout: 10_000 })
  const write = vi.fn()
  window.showSaveFilePicker = async () => ({ createWritable: async () => ({ write, close: vi.fn() }) })
  vi.mocked(serializeDocument).mockResolvedValueOnce(data)
  await press('Save as file')
  expect(write).toHaveBeenCalledWith(data)
  expect(text(live()[0])).toContain('File saved.')
})
