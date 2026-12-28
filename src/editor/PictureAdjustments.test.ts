// @vitest-environment vue-client
import { readFileSync } from 'node:fs'
import { h, nextTick, ref } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { click, findAll, mountComponent, textContent } from '../../tests/helpers/mount-component.ts'
import { createDesignEditor, provideEditor } from '../engine/index.ts'
import '../engine/test-assets.ts'
import * as easy from '../engine/easy.ts'
import { createAutosaveController } from '../storage/autosave.ts'
import { createBrowserStore } from '../storage/browser-store.ts'
import { createStubIndexedDB } from '../storage/stub-idb.ts'
import FileControls from '../storage/FileControls.vue'
import { createViewController } from './view.ts'
import EasyControls from './EasyControls.vue'

type Control = ReturnType<typeof findAll>[number]
function fire(input: Control, name: string, props = {}) {
  const event = { target: input, preventDefault() {}, stopPropagation() {}, ...props }
  ;(input['on' + name] as (event: unknown) => void)(event)
}
function type(input: Control, value: string) {
  input.value = value
  input.valueAsNumber = value === '' ? NaN : Number(value)
  fire(input, 'Input')
}
function mount() {
  const { editor, graph, page } = createDesignEditor()
  const imageHash = editor.storeImage(readFileSync('public/apple-touch-icon.png'))
  const photo = { type: 'IMAGE', imageHash, visible: true, opacity: 1, color: { r: 1, g: 1, b: 1, a: 1 } } as const
  const picture = graph.createNode('RECTANGLE', page.id, { fills: [photo] })
  const other = graph.createNode('RECTANGLE', page.id, { fills: [photo] })
  const slot = graph.createNode('RECTANGLE', page.id, { fills: [{ ...photo, type: 'SOLID' }] })
  editor.select([picture.id])
  const view = createViewController({ width: 320, height: 640, storage: null })
  view.showPanel('Uploads')
  const ready = ref(true)
  const { app, root } = mountComponent({ setup() {
    provideEditor(editor)
    return () => h(EasyControls, { view, canvasReady: ready.value })
  } })
  onTestFinished(() => { app.unmount(); editor.dispose(); vi.restoreAllMocks() })
  const button = (name: string) => findAll(root, node => node.tag === 'button' && (node['aria-label'] ?? textContent(node).trim()) === name)[0]
  const controls = (type: string) => findAll(root, node => node.type === type)
  const opener = button('Adjust picture')
  expect(opener).toBeDefined()
  async function open() {
    click(opener)
    await nextTick()
    expect(controls('range')).toHaveLength(3)
    return { numbers: controls('number'), ranges: controls('range') }
  }
  return { editor, picture, slot, other, view, button, root, opener, open, ready, controls }
}

test.each(['ctrlKey', 'metaKey'])('%s + S saves the number still in focus before showing Saved', async modifier => {
  const { editor, picture, open } = mount()
  const store = createBrowserStore(createStubIndexedDB().idb)
  vi.stubGlobal('window', new EventTarget())
  const storage = createAutosaveController(editor, { store })
  storage.markReady()
  const files = mountComponent({ render: () => h(FileControls, { storage, canvasReady: true }) })
  onTestFinished(() => { files.app.unmount(); storage.dispose(); vi.unstubAllGlobals() })
  const { numbers: [, contrast] } = await open()
  type(contrast, '25')
  const keys = { key: 's', [modifier]: true }
  fire(contrast, 'Keydown', keys)
  const event = Object.assign(new Event('keydown', { cancelable: true }), keys)
  contrast.closest = () => null
  Object.defineProperty(event, 'target', { value: contrast })
  expect(window.dispatchEvent(event)).toBe(false)
  await vi.waitFor(() => expect(textContent(files.root)).toContain('Saved in this browser'), { timeout: 10_000 })
  const copy = createDesignEditor()
  const reopened = createAutosaveController(copy.editor, { store })
  onTestFinished(() => { reopened.dispose(); copy.editor.dispose() })
  expect(await reopened.restore(storage.state.id!)).toBe(true)
  expect(copy.editor.graph.getNode(picture.id)?.fills[0].filters?.contrast).toBeCloseTo(0.25)
})

test('unrelated scene edits skip full picture target resolution until the panel opens', async () => {
  const { editor, other, open } = mount()
  const resolve = vi.spyOn(easy, 'picturePaint')
  editor.updateNode(other.id, { name: 'Another layer' })
  await nextTick()
  const closed = resolve.mock.calls.length
  await open()
  expect(resolve).toHaveBeenCalled()
  expect(closed).toBe(0)
})

test('closing Adjust picture restores the Elements search and its results', async () => {
  const { button, controls, open } = mount()
  click(button('Elements'))
  await nextTick()
  expect(button('Triangle')).toBeDefined()
  type(controls('search')[0], 'star')
  await nextTick()
  expect(button('Triangle')).toBeUndefined()
  const star = button('Star')
  expect(star).toBeDefined()
  await open()
  click(button('Close Adjust picture panel'))
  await nextTick()
  expect(controls('search')[0].value).toBe('star')
  expect(button('Star')).toBe(star)
  expect(button('Triangle')).toBeUndefined()
})

test('Reset explains a failure beside its button outside the scrolling fields', async () => {
  const { open, editor, button, root } = mount()
  const { numbers: [brightness] } = await open()
  fire(brightness, 'Keydown', { key: 'ArrowUp' })
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(editor, 'updateNode').mockImplementationOnce(() => { throw new Error('private') })
  const reset = button('Reset')
  click(reset)
  await nextTick()
  expect(log.mock.calls).toEqual([['design.easy.adjust_picture_failed']])
  const error = findAll(root, n => n.id === 'reset-error')[0]
  expect(textContent(error)).toContain('Couldn’t adjust')
  expect(error.parent === reset.parent).toBe(true)
  expect((error.parent as Control).class).not.toBe('panel-body')
  click(reset)
  await nextTick()
  expect(brightness.value).toBe(0)
  expect(textContent(root)).not.toContain('Couldn’t adjust')
})

test.each([
  { gesture: 'double click', final: 0, undone: 25 },
  { gesture: 'double click with movement', final: 0, undone: 25 },
  { gesture: 'return drag', final: 25, undone: 0 },
])('$gesture leaves no intermediate track position in history', async ({ gesture, final, undone }) => {
  const { editor, open } = mount()
  const { numbers: [, contrast], ranges: [, track] } = await open()
  type(contrast, '25')
  fire(contrast, 'Blur')
  await nextTick()
  if (track.onMousedown) fire(track, 'Mousedown', { detail: 1 })
  type(track, '60')
  await nextTick()
  if (gesture === 'return drag') {
    type(track, '25')
    fire(track, 'Change')
  } else {
    fire(track, 'Change')
    if (track.onMousedown) fire(track, 'Mousedown', { detail: 2 })
    if (gesture === 'double click with movement') {
      type(track, '61')
      fire(track, 'Change')
    }
    fire(track, 'Dblclick')
  }
  await nextTick()
  expect(contrast.value).toBe(final)
  editor.undoAction()
  await nextTick()
  expect(contrast.value).toBe(undone)
  // A drag back to the same value keeps the Redo step too.
  expect(editor.undo.canRedo).toBe(true)
  type(track, '60')
  type(track, String(undone))
  fire(track, 'Change')
  editor.redoAction()
  await nextTick()
  expect(contrast.value).toBe(final)
})

test('one temporary panel keeps Replace picture, restores Uploads and focus, and skips empty slots', async () => {
  const { editor, slot, view, button, root, opener, open } = mount()
  expect(button('Add picture')).toBeDefined()
  opener.focus = vi.fn()
  await open()
  expect(button('Add picture')).toBeUndefined()
  expect(button('Replace picture')).toBeDefined()
  expect(view.panel).toBe('Uploads')
  expect(findAll(root, n => n.tag === 'nav').map(textContent)).toEqual(['ElementsTextUploadsColours'])
  click(button('Close Adjust picture panel'))
  await nextTick()
  expect(opener.focus).toHaveBeenCalled()
  expect(button('Add picture')).toBeDefined()
  editor.select([slot.id])
  await nextTick()
  expect(button('Replace picture')).toBeDefined()
  expect(button('Adjust picture')).toBeUndefined()
})

test('signed arrow steps, invalid draft, Escape, Enter, blur, double click, Reset and history follow the actual paint', async () => {
  const { editor, picture, root, open, button } = mount()
  const { numbers, ranges } = await open()
  expect(ranges.map(row => row['aria-label'])).toEqual(['Brightness', 'Contrast', 'Saturation'])
  const [brightness, contrast, saturation] = numbers
  fire(brightness, 'Keydown', { key: 'ArrowDown' })
  await nextTick()
  fire(ranges[0], 'Keydown', { key: 'ArrowRight', shiftKey: true })
  await nextTick()
  expect(brightness.value).toBe(9)
  for (const invalid of ['', '101', '-105']) {
    type(contrast, invalid)
    await nextTick()
    fire(contrast, 'Blur')
    await nextTick()
    expect(textContent(root)).toContain('Use a number from −100 to 100.')
    expect(contrast['aria-invalid']).toBeTruthy()
    expect(contrast.value).toBe(invalid)
    expect(picture.fills[0].filters).toEqual({ exposure: 0.09 })
  }
  fire(contrast, 'Keydown', { key: 'Escape' })
  await nextTick()
  expect(textContent(root)).not.toContain('Use a number')
  expect(contrast.value).toBe(0)
  type(contrast, '23')
  fire(contrast, 'Keydown', { key: 'Enter' })
  type(saturation, '-100')
  fire(saturation, 'Blur')
  await nextTick()
  expect(picture.fills[0].filters).toEqual({ exposure: 0.09, contrast: 0.23, saturation: -1 })
  fire(ranges[1], 'Dblclick')
  await nextTick()
  expect(contrast.value).toBe(0)
  click(button('Reset'))
  await nextTick()
  expect(numbers.map(row => row.value)).toEqual([0, 0, 0])
  editor.undoAction()
  await nextTick()
  expect(numbers.map(row => row.value)).toEqual([9, 0, -100])
  editor.redoAction()
  await nextTick()
  expect(numbers.map(row => row.value)).toEqual([0, 0, 0])
})

test.each(['selection', 'replacement'])('a late input after %s cannot adjust either picture and closes the panel', async change => {
  const { open, controls, editor, picture, other } = mount()
  const { ranges: [range] } = await open()
  type(range, '15')
  await nextTick()
  type(range, '19')
  expect(picture.fills[0].filters?.exposure).toBe(0.19)
  if (change === 'selection') editor.select([other.id])
  else editor.updateNode(picture.id, { fills: [{ ...other.fills[0], imageHash: editor.storeImage(readFileSync('public/icon-512.png')) }] })
  const before = structuredClone([picture.fills, other.fills])
  type(range, '90')
  await nextTick()
  expect(controls('range')).toHaveLength(0)
  expect([picture.fills, other.fills]).toEqual(before)
  expect(editor.undo.stacks.undo.map(step => step.label)).toEqual(['Brightness 19'])
})

test('blocked states explain themselves and a failed drag restores the value and can be retried', async () => {
  const { open, ready, root, editor, picture, opener } = mount()
  ready.value = false
  await nextTick()
  expect(opener.disabled).toBe(true)
  expect(textContent(root)).toContain('Waiting for the canvas.')
  ready.value = true
  editor.updateNode(picture.id, { locked: true })
  await nextTick()
  expect(textContent(root)).toContain('Unlock the layer first.')
  editor.updateNode(picture.id, { locked: false })
  await nextTick()
  const { ranges: [range] } = await open()
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(editor, 'updateNode').mockImplementationOnce(() => { throw new Error('private') })
  type(range, '42')
  await nextTick()
  expect(textContent(root)).toContain('Couldn’t adjust this picture. Try again.')
  expect(log.mock.calls).toEqual([['design.easy.adjust_picture_failed']])
  expect(range.value).toBe(0)
  type(range, '15')
  await nextTick()
  expect(picture.fills[0].filters?.exposure).toBe(0.15)
  expect(textContent(root)).not.toContain('Couldn’t adjust')
})

test('change, pointer cancel and blur each end a drag, Escape keeps the last preview and a closed control cannot write', async () => {
  const { editor, open, controls, root, picture, opener } = mount()
  opener.focus = vi.fn()
  const { ranges: [, contrast] } = await open()
  for (const [index, end] of ['Change', 'Pointercancel', 'Blur'].entries()) {
    type(contrast, '1')
    type(contrast, String(index + 2))
    fire(contrast, end)
    await nextTick()
  }
  type(contrast, '5')
  await nextTick()
  expect(editor.undo.stacks.undo.map(step => step.label)).toEqual(['Contrast 2', 'Contrast 3', 'Contrast 4', 'Contrast 5'])
  fire(findAll(root, node => node.class === 'easy-panel')[0], 'Keydown', { key: 'Escape' })
  await nextTick()
  expect(controls('range')).toHaveLength(0)
  expect(opener.focus).toHaveBeenCalled()
  type(contrast, '90')
  expect(picture.fills[0].filters?.contrast).toBe(0.05)
})

test('multiple selection and another page close the panel before an old field can commit', async () => {
  const { editor, open, controls, picture, other, button } = mount()
  const { numbers: [brightness] } = await open()
  type(brightness, '23')
  const before = structuredClone(picture.fills)
  editor.select([picture.id, other.id])
  fire(brightness, 'Blur')
  await nextTick()
  expect(controls('range')).toHaveLength(0)
  expect(button('Adjust picture')).toBeUndefined()
  editor.select([picture.id])
  await nextTick()
  click(button('Adjust picture'))
  await nextTick()
  const range = controls('range')[0]
  expect(range).toBeDefined()
  editor.state.currentPageId = editor.graph.addPage('Other').id
  type(range, '10')
  await nextTick()
  expect(controls('range')).toHaveLength(0)
  expect(picture.fills).toEqual(before)
})
