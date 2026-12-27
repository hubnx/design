// @vitest-environment vue-client
import { setImmediate } from 'node:timers/promises'
import { nextTick } from 'vue'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import { click, findAll, mountComponent, textContent } from '../../tests/helpers/mount-component.ts'
import * as engine from '../engine/index.ts'
import DownloadDialog from './DownloadDialog.vue'
import { downloadChoices } from './download.ts'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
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
  async function format(value: string) {
    const select = tag('select')
    select.options = findAll(select, node => node.tag === 'option')
    for (const option of select.options as typeof root[]) option.selected = option.value === value
    await change(select)
  }
  async function check(value: string | number) {
    const input = findAll(root, node => node.tag === 'input' && (node.value === value || node.type === value))[0]!
    expect(input.disabled).toBeFalsy()
    input.checked = true
    await change(input)
  }
  return { button, check, format, message, submit, tag, dialog, editor, frame, write, exporting, save, downloaded, anchor }
}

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
