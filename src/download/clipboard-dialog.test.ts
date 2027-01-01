// @vitest-environment vue-client
import { readFile } from 'node:fs/promises'
import { setImmediate } from 'node:timers/promises'
import { nextTick } from 'vue'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import { click, findAll, mountComponent, textContent } from '../../tests/helpers/mount-component.ts'
import * as engine from '../engine/index.ts'
import { createAutosaveController } from '../storage/autosave.ts'
import DownloadDialog from './DownloadDialog.vue'
import { downloadChoices } from './download.ts'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('copying a PNG and a failed export leave the day for the first successful download', async () => {
  const { button, check, editor, frame, submit, save, message } = mount()
  const controller = createAutosaveController(editor)
  onTestFinished(() => controller.dispose())
  controller.markReady()
  vi.useFakeTimers({ now: new Date('2027-01-01T12:00:00Z'), toFake: ['Date'] })
  const send = vi.fn(async () => new Response())
  vi.stubEnv('PROD', true).stubGlobal('fetch', send)
  await check('selection')
  await click(button('Copy as PNG'))
  expect(message()).toMatch(/copied/i)
  const child = editor.graph.getChildren(frame.id)[0]
  const fills = child.fills
  editor.graph.updateNode(child.id, { fills: [{ ...fills[0], type: 'IMAGE', imageHash: 'lost' }] })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await submit()
  expect(message()).toMatch(/missing/)
  expect(send).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
  editor.graph.updateNode(child.id, { fills })
  await submit()
  expect(send).toHaveBeenCalledOnce()
})

function mount() {
  const save = vi.fn()
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: save })
  Object.assign(downloadChoices(0), { prefs: { format: 'png', quality: 90, limit: 0 }, scale: 1, transparent: false })
  const { editor, graph, page } = engine.createDesignEditor()
  const frame = graph.createNode('FRAME', page.id, { width: 100, height: 50 })
  graph.createNode('RECTANGLE', frame.id, { width: 10, height: 10,
    fills: [{ type: 'SOLID', visible: true, opacity: 1, color: { r: 1, g: 0, b: 0, a: 1 } }],
  })
  editor.select([frame.id])
  vi.spyOn(engine, 'useEditor').mockReturnValue(editor)
  const exporting = vi.spyOn(engine, 'exportDesign')
  const write = vi.fn(async () => {})
  vi.stubGlobal('navigator', { clipboard: { write } })
  vi.stubGlobal('ClipboardItem', class { constructor(readonly parts: Record<string, Promise<Blob>>) {} })
  const downloaded = vi.fn()
  vi.stubGlobal('window', new EventTarget())
  window.addEventListener('design:downloaded', downloaded)
  const anchor = { click: vi.fn(), remove: vi.fn() }
  vi.stubGlobal('document', { createElement: () => anchor, body: { append: vi.fn() } })

  const { app, root } = mountComponent(DownloadDialog)
  onTestFinished(() => { app.unmount(); editor.dispose() })
  const tag = (name: string) => findAll(root, node => node.tag === name)[0]!
  const checkbox = () => findAll(root, node => node.type === 'checkbox')[0]
  const dialog = tag('dialog')
  expect(dialog.open).toBe(true) // mountComponent supplies showModal
  dialog.close = vi.fn((result = '') => { dialog.open = false; dialog.returnValue = result })
  const button = (name: string) => findAll(root, node => node.tag === 'button' && textContent(node) === name)[0]
  const message = () => textContent(findAll(root, node => node['aria-live'] === 'polite')[0])
  const submit = () => (tag('form').onSubmit as (event: Event) => Promise<void>)(new Event('submit'))

  async function change(control: typeof root) {
    ;(tag('form').onInput as () => void)()
    ;(control.change as () => void)()
    await nextTick()
  }
  async function choose(select: typeof root, value: string | number) {
    select.options = findAll(select, node => node.tag === 'option')
    for (const option of select.options as typeof root[]) option.selected = option.value === value
    await change(select)
  }
  const format = (value: string) => choose(tag('select'), value)
  async function check(value: string | number, { checked = true } = {}) {
    const input = findAll(root, node => node.tag === 'input' && (node.value === value || node.type === value))[0]!
    expect(input.disabled).toBeFalsy()
    input.checked = checked
    await change(input)
  }
  return { root, button, check, checkbox, choose, format, message, submit, tag, dialog, editor, frame, write, exporting, save, downloaded, anchor }
}

test('WebP shares the transparency choice, explains it only when checked and downloads the chosen Selection once', async () => {
  const { root, check, checkbox, choose, format, tag, submit, dialog, editor, exporting, anchor, downloaded, save } = mount()
  const fileType = tag('select')
  const hint = 'Removes outer frame backgrounds, including picture fills. Layers inside stay. Without a frame, nothing changes.'
  await format('webp')
  expect(checkbox()).toBeDefined()
  expect(checkbox().checked).toBe(false)
  await check('checkbox')
  const label = checkbox().parent as typeof root
  expect(label.tag).toBe('label')
  expect(textContent(label).trim()).toBe('Transparent background')
  const description = checkbox()['aria-describedby']
  expect(description).toBeTruthy()
  expect(textContent(findAll(root, node => node.id === description)[0])).toBe(hint)
  await check('checkbox', { checked: false })
  expect(checkbox()['aria-describedby']).toBeFalsy()
  expect(textContent(root)).not.toContain(hint)
  await check('checkbox')
  await check('selection')
  const buttons = () => findAll(root, node => node.tag === 'button').map(textContent)
  for (const type of ['png', 'svg']) {
    await format(type)
    expect(checkbox().checked).toBe(true)
    expect(checkbox()['aria-describedby']).toBeFalsy()
    expect(textContent(root)).not.toContain(hint)
    expect(buttons()).toContain(type === 'png' ? 'Copy as PNG' : 'Copy SVG code')
  }
  for (const type of ['jpg', 'pdf', 'fig']) {
    await format(type)
    expect(checkbox()).toBeUndefined()
    expect(textContent(root)).not.toContain(hint)
  }
  await format('webp')
  expect(tag('select')).toBe(fileType)
  expect(checkbox().checked).toBe(true)
  expect(textContent(root)).toContain(hint)
  expect(buttons()).toEqual(['Close', 'Download'])
  await check(2)
  const quality = findAll(root, node => node.type === 'range')[0]
  quality.value = '78'
  ;(quality.input as (event: unknown) => void)({ target: quality })
  await choose(findAll(root, node => node.tag === 'select')[1], 500_000)
  await vi.waitFor(() => expect(textContent(tag('output'))).toBe('200 × 100 px'), { timeout: 10_000 })
  await submit()
  expect(exporting).toHaveBeenCalledExactlyOnceWith(editor, expect.objectContaining({
    format: 'webp', scope: 'selection', transparent: true, scale: 2, quality: 78, maxBytes: 500_000,
  }))
  expect(anchor.click).toHaveBeenCalledOnce()
  expect(downloaded).toHaveBeenCalledOnce()
  expect(downloaded.mock.calls[0][0].detail).toEqual({ format: 'webp' })
  expect(save).toHaveBeenCalledOnce()
  expect(JSON.parse(save.mock.calls[0][1])).toEqual({ format: 'webp', quality: 78, limit: 500_000 })
  expect(dialog.close).toHaveBeenCalledExactlyOnceWith('Download started.')
})

test.each(['Cancel', 'Escape'])('%s during a slow WebP discards the encoded file and keeps the choice on reopen', async key => {
  const exportDesign = engine.exportDesign
  const { button, check, checkbox, format, tag, submit, dialog, exporting, anchor, downloaded, save, message } = mount()
  await format('webp')
  expect(checkbox()).toBeDefined()
  await check('checkbox')
  const release = Promise.withResolvers<void>()
  onTestFinished(() => release.resolve())
  let encoded: ReturnType<typeof exportDesign>
  exporting.mockImplementationOnce(async (...args) => {
    encoded = exportDesign(...args)
    const result = await encoded
    await release.promise
    return result
  })
  vi.useFakeTimers()
  const pending = submit()
  const repeated = submit()
  await nextTick()
  expect(exporting).toHaveBeenCalledOnce()
  expect((await encoded!).mimeType).toBe('image/webp')
  await vi.advanceTimersByTimeAsync(299)
  expect(button('Download').disabled).toBe(true)
  expect(button('Cancel').disabled).toBeFalsy()
  expect(message()).toBe('')
  expect(tag('progress')).toBeUndefined()
  await vi.advanceTimersByTimeAsync(1)
  expect(message()).toBe('Downloading… 0 of 1')
  expect(button('Downloading… 0 of 1').disabled).toBe(true)
  await vi.advanceTimersByTimeAsync(4699)
  expect(tag('progress')).toBeUndefined()
  await vi.advanceTimersByTimeAsync(1)
  expect(tag('progress')['aria-label']).toBe('Preparing the file')
  expect(tag('progress').value).toBeUndefined()
  if (key === 'Cancel') await click(button('Cancel'))
  else (dialog.onCancel as (event: Event) => void)(new Event('cancel'))
  await nextTick()
  expect(dialog.open).toBe(false)
  expect(message()).toBe('')
  expect(tag('progress')).toBeUndefined()
  expect(button('Downloading… 0 of 1')).toBeUndefined()

  const reopened = mountComponent(DownloadDialog)
  onTestFinished(() => reopened.app.unmount())
  expect(findAll(reopened.root, node => node.type === 'checkbox')[0].checked).toBe(true)
  expect(textContent(reopened.root)).toContain('Removes outer frame backgrounds')
  release.resolve()
  await Promise.all([pending, repeated])
  expect(anchor.click).not.toHaveBeenCalled()
  expect(downloaded).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
  expect(dialog.close).toHaveBeenCalledOnce()
  expect(dialog.returnValue).toBe('')
  expect(message()).toBe('')
})

test('a finished WebP cannot start a download after another design replaces it', async () => {
  const exportDesign = engine.exportDesign
  const next = engine.createDesignEditor()
  onTestFinished(() => next.editor.dispose())
  const { editor, check, checkbox, format, submit, dialog, exporting, anchor, downloaded, save } = mount()
  await format('webp')
  expect(checkbox()).toBeDefined()
  await check('checkbox')
  exporting.mockImplementationOnce(async (...args) => {
    const result = await exportDesign(...args)
    editor.replaceGraph(next.graph)
    return result
  })
  await submit()
  await expect(exporting.mock.results[0].value).resolves.toMatchObject({ mimeType: 'image/webp' })
  expect(editor.graph).toBe(next.graph)
  expect(anchor.click).not.toHaveBeenCalled()
  expect(downloaded).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
  expect(dialog.close).not.toHaveBeenCalled()
})

test('a missing child picture blocks transparent WebP by name until repaired, then retries the same download', async () => {
  const { button, check, checkbox, format, submit, dialog, editor, frame, exporting, anchor, downloaded, save, message } = mount()
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const child = editor.graph.getChildren(frame.id)[0]
  editor.graph.updateNode(child.id, { name: 'Badge detail', fills: [{ ...child.fills[0], type: 'IMAGE', imageHash: 'lost' }] })
  await format('webp')
  expect(checkbox()).toBeDefined()
  await check('checkbox')
  await check('selection')
  await check(2)
  await submit()
  await nextTick()
  expect(message().trim()).toBe('The picture on “Badge detail” is missing. Replace it and try again.')
  expect(log.mock.calls).toEqual([['design.export.failed', 'webp']])
  expect(dialog.open).toBe(true)
  expect(button('Download').disabled).toBe(false)
  expect(checkbox().checked).toBe(true)
  expect(anchor.click).not.toHaveBeenCalled()
  expect(downloaded).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
  editor.graph.images.set('lost', await readFile('public/apple-touch-icon.png'))
  await submit()
  await nextTick()
  expect(exporting).toHaveBeenCalledTimes(2)
  expect(exporting.mock.calls[0][1]).toMatchObject({ format: 'webp', scope: 'selection', transparent: true, scale: 2 })
  expect(exporting.mock.calls[1][1]).toEqual(exporting.mock.calls[0][1])
  expect(message()).toBe('')
  expect(anchor.click).toHaveBeenCalledOnce()
  expect(downloaded).toHaveBeenCalledOnce()
  expect(save).toHaveBeenCalledOnce()
  expect(dialog.close).toHaveBeenCalledExactlyOnceWith('Download started.')
})

test('only PNG and SVG offer Copy, and only for a live Selection', async () => {
  const { check, format, button, editor, write, exporting, message } = mount()
  await check('selection')
  const copy = button('Copy as PNG')
  expect(copy).toMatchObject({ type: 'button', class: 'button-secondary' })
  await check('page')
  expect(button('Copy as PNG')).toBeUndefined()
  await format('svg')
  expect(button('Copy SVG code')).toBeUndefined()
  await check('selection')
  expect(button('Copy SVG code')).toMatchObject({ type: 'button', class: 'button-secondary' })
  for (const type of ['jpg', 'webp', 'pdf', 'fig']) {
    await format(type)
    expect(button('Copy SVG code') ?? button('Copy as PNG')).toBeUndefined()
  }
  await format('png')
  const pressed = button('Copy as PNG')
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  editor.select([])
  await click(pressed)
  await nextTick()
  expect(button('Copy as PNG')).toBeUndefined()
  expect(message()).toMatch(/select a layer/i)
  expect(log).toHaveBeenCalledWith('design.copy_export.failed')
  expect(write).not.toHaveBeenCalled()
  expect(exporting).not.toHaveBeenCalled()
})

test('one PNG export uses the form choices and waits for acceptance. Only Download saves, clicks and counts', async () => {
  const { button, check, message, dialog, submit, tag, editor, exporting, write, anchor, downloaded, save } = mount()
  await check('selection')
  await check(3)
  await check('checkbox')
  const accepted = Promise.withResolvers<void>()
  write.mockReturnValueOnce(accepted.promise)
  const copy = button('Copy as PNG')
  const pending = click(copy)
  expect(write).toHaveBeenCalledOnce()
  await click(copy)
  await submit()
  await nextTick()
  expect(copy.disabled).toBe(true)
  expect(tag('fieldset').disabled).toBe(true)
  expect(button('Download').disabled).toBe(true)
  expect(exporting).toHaveBeenCalledExactlyOnceWith(editor, expect.objectContaining({
    scope: 'selection', format: 'png', transparent: true, scale: 3,
  }))
  await exporting.mock.results[0].value
  await nextTick()
  expect(message()).not.toMatch(/copied/i)
  accepted.resolve()
  await pending
  await nextTick()
  expect(message()).toMatch(/copied/i)
  expect(dialog.open).toBe(true)
  expect(copy.disabled).toBe(false)
  expect(write).toHaveBeenCalledOnce()
  expect(anchor.click).not.toHaveBeenCalled()
  expect(downloaded).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
  expect(editor.undo.canUndo).toBe(false)
  await submit()
  expect(exporting).toHaveBeenCalledTimes(2)
  expect(exporting.mock.calls[1][1]).toMatchObject({ format: 'png', scope: 'selection', scale: 3, transparent: true })
  expect(write).toHaveBeenCalledOnce()
  expect(anchor.click).toHaveBeenCalledOnce()
  expect(downloaded).toHaveBeenCalledOnce()
  expect(save).toHaveBeenCalledOnce()
  expect(dialog.close).toHaveBeenCalledWith('Download started.')
})

test('an early clipboard refusal blocks a second export until the first finishes', async () => {
  const exportDesign = engine.exportDesign
  const { button, check, exporting, write } = mount()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await check('selection')
  const resume = Promise.withResolvers<void>()
  exporting.mockImplementationOnce(async (...args) => {
    await resume.promise
    return exportDesign(...args)
  })
  write.mockRejectedValueOnce(new Error('refused'))
  const copy = button('Copy as PNG')
  const pending = click(copy)
  await setImmediate() // Let the refusal reach the dialog while the export is still held.
  expect.soft(copy.disabled).toBe(true)
  expect.soft(button('Download').disabled).toBe(true)
  const retry = click(copy)
  expect.soft(exporting).toHaveBeenCalledOnce()
  resume.resolve()
  await Promise.all([pending, retry])
  expect(copy.disabled).toBe(false)
  expect(button('Download').disabled).toBe(false)
})

test('a refused SVG copy leaves Download ready and retries with the same choices and visible export warnings', async () => {
  const { button, check, format, dialog, message, editor, frame, exporting, write, tag } = mount()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  editor.graph.updateNode(frame.id, { effects: [{ type: 'GLASS', visible: true } as typeof frame.effects[number]] })
  await format('svg')
  await check('selection')
  await check('checkbox')
  write.mockRejectedValueOnce(new Error('refused'))
  await click(button('Copy SVG code'))
  await nextTick()
  expect(message()).toMatch(/clipboard.*Download/i)
  expect(message()).toContain('GLASS')
  expect(tag('svg')).toBeDefined()
  expect(button('Download').disabled).toBe(false)
  expect(button('Copy SVG code').disabled).toBe(false)
  await click(button('Copy SVG code'))
  await nextTick()
  expect(exporting).toHaveBeenCalledTimes(2)
  expect(exporting.mock.calls[1][1]).toMatchObject({ format: 'svg', scope: 'selection', transparent: true })
  expect(message()).toMatch(/copied/i)
  expect(message()).toContain('GLASS')
  expect(message()).not.toMatch(/download/i)
  expect(dialog.open).toBe(true)
  await check('page')
  expect(message()).toBe('')
})

test.each(['Close', 'Escape'])('%s dismisses a slow copy without announcing a late write', async key => {
  const { button, check, message, dialog, tag, write } = mount()
  await check('selection')
  vi.useFakeTimers()
  const accepted = Promise.withResolvers<void>()
  write.mockReturnValueOnce(accepted.promise)
  const pending = click(button('Copy as PNG'))
  await vi.advanceTimersByTimeAsync(300)
  expect(button('Copying…')).toBeDefined()
  await vi.advanceTimersByTimeAsync(4700)
  expect(tag('progress')).toBeDefined()
  if (key === 'Close') click(button('Close'))
  else (dialog.onCancel as (event: Event) => void)(new Event('cancel'))
  expect(dialog.open).toBe(false)
  accepted.resolve()
  await pending
  await nextTick()
  expect(message()).not.toMatch(/copied/i)
})
