// @vitest-environment vue-client
import { h, nextTick } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { createDesignEditor, getAltText, openFigBytes, provideEditor, serializeDocument } from '../engine/index.ts'
import { mountComponent, findAll, textContent as content } from '../../tests/helpers/mount-component.ts'
import AccessibilityCheck from './AccessibilityCheck.vue'

type Node = {
  tag?: string
  text?: string
  children: Node[]
  parent?: Node
  focus: () => void
  onBlur?: (event?: { relatedTarget: Node | null }) => void
  onMousedown?: (event: MouseEvent) => void
  onClick?: () => Promise<void>
  onClose?: () => void
  onInput?: (event: { target: { value: string } }) => void
  onChange?: (event: { target: { value: string } }) => void
  [key: string]: unknown
}

function mount() {
  vi.useFakeTimers()
  const { editor, graph, page } = createDesignEditor()
  const white = { type: 'SOLID' as const, color: { r: 1, g: 1, b: 1, a: 1 }, opacity: 1, visible: true }
  const frame = graph.createNode('FRAME', page.id, { width: 300, fills: [white] })
  const photo = graph.createNode('RECTANGLE', frame.id, { x: 200, name: 'Pond', fills: [{ ...white, type: 'IMAGE' }] })
  const heading = graph.createNode('TEXT', frame.id, { name: 'Caption', text: 'Sunrise', fontSize: 16,
    fills: [{ ...white, color: { r: 0.6, g: 0.6, b: 0.6, a: 1 } }] })
  const read = vi.spyOn(graph, 'getNode')
  const { root, app } = mountComponent({ setup() {
    provideEditor(editor)
    return () => h(AccessibilityCheck)
  } })
  let active: Node | undefined
  function find(tag: string, label?: string) {
    const found = findAll(root, node => node.tag === tag && (!label || node['aria-label'] === label))[0] as Node
    if (found && !vi.isMockFunction(found.focus)) found.focus = vi.fn(() => { active = found })
    return found
  }
  onTestFinished(() => {
    app.unmount()
    editor.dispose()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  const opener = find('button', 'Accessibility check')
  async function open() {
    await opener.onClick!()
    const dialog = find('dialog')
    dialog.close = () => dialog.onClose!()
    dialog.matches = (selector: string) => selector === ':focus-within' && findAll(dialog, node => node === active).length > 0
    const close = findAll(dialog, node => node.autofocus != null)[0] as Node
    close.focus = vi.fn(() => { active = close })
    close.focus()
  }
  return { editor, graph, page, photo, heading, read, find, opener, open, active: () => active }
}

test('the badge starts only on opening and refreshes a second after the last change, even when closed', async () => {
  const { editor, graph, photo, heading, opener, open, read, find } = mount()
  editor.state.sceneVersion++
  await vi.advanceTimersByTimeAsync(1000)
  expect(read).not.toHaveBeenCalled()
  expect(content(opener)).toBe('')
  await open()
  expect(find('dialog').open).toBe(true)
  expect(content(opener)).toBe('2')
  find('dialog').onClose!()
  await nextTick()
  expect(opener.focus).toHaveBeenCalledOnce()
  graph.updateNode(photo.id, { visible: false })
  await vi.advanceTimersByTimeAsync(700)
  graph.updateNode(heading.id, { visible: false })
  await vi.advanceTimersByTimeAsync(999)
  expect(content(opener)).toBe('2')
  await vi.advanceTimersByTimeAsync(1)
  expect(content(opener)).toBe('')
  await open()
  expect(content(find('dialog'))).toContain('No accessibility problems found.')
})

test('the dialog lists both issues, counts typing live and resolves a complete description as one edit', async () => {
  const { editor, photo, opener, open, find } = mount()
  await open()
  const dialog = find('dialog')
  expect(content(dialog)).toContain('1 picture needs a description, 1 text is hard to read.')
  expect(content(dialog)).toContain('Pictures')
  expect(content(dialog)).toContain('Pond')
  expect(content(dialog)).toContain('Text contrast')
  expect(content(dialog)).toContain('Caption')
  expect(content(dialog)).toContain('2.8 : 1, needs 4.5 : 1')
  const field = find('input', 'Description for Pond')
  expect(field.maxlength).toBe(250)
  field.onInput!({ target: { value: 'A' } })
  field.onInput!({ target: { value: 'A duck' } })
  await nextTick()
  expect(content(find('output'))).toBe('6 / 250')
  field.onBlur?.()
  await nextTick()
  expect(getAltText(photo).text).toBe('A duck')
  expect(content(dialog)).not.toContain('Pond')
  expect(content(opener)).toBe('1')
  editor.undoAction()
  await vi.advanceTimersByTimeAsync(1000)
  expect(content(dialog)).toContain('Pond')
  expect(editor.undo.canUndo).toBe(false)
  const checkbox = find('input', 'Decorative, Pond')
  checkbox.onChange!({ target: { value: 'on' } })
  await nextTick()
  expect(getAltText(photo).decorative).toBe(true)
  expect(content(dialog)).not.toContain('Pond')
})

test.each(['Decorative', 'Show'])('the row stays in place through a press on %s after typing', async action => {
  const { editor, photo, heading, open, find, opener } = mount()
  await open()
  const field = find('input', 'Description for Pond')
  field.focus()
  field.onInput!({ target: { value: 'A duck' } })
  await nextTick()
  const checkbox = find('input', 'Decorative, Pond')
  const target = action === 'Show' ? find('button', 'Show Caption') : checkbox.parent!
  const press = new Event('mousedown', { cancelable: true }) as MouseEvent
  for (let node: Node | undefined = target; node; node = node.parent) node.onMousedown?.(press)
  if (!press.defaultPrevented) field.onBlur?.({ relatedTarget: null })
  await nextTick()
  expect(find('input', 'Description for Pond') === field).toBe(true)
  if (action === 'Show') {
    await target.onClick!()
    expect([...editor.state.selectedIds]).toEqual([heading.id])
  } else {
    // Clicking the label can move focus to the checkbox before it changes.
    field.onBlur?.({ relatedTarget: checkbox })
    await nextTick()
    find('input', 'Decorative, Pond').onChange!({ target: { value: 'on' } })
    await nextTick()
    expect(getAltText(photo)).toEqual({ text: '', decorative: true })
    expect(content(opener)).toBe('1')
    expect(find('input', 'Decorative, Pond')).toBeUndefined()
  }
})

test('a failing contrast ratio never rounds up to the required ratio in the dialog', async () => {
  const { graph, heading, open, find } = mount()
  const grey = 119 / 255
  graph.updateNode(heading.id, { fills: [{ ...heading.fills[0]!, color: { r: grey, g: grey, b: grey, a: 1 } }] })
  await open()
  expect(content(find('dialog'))).toContain('4.48 : 1, needs 4.5 : 1')
})

test('Show switches back to the audited page before selecting and zooming to the layer', async () => {
  const { editor, graph, page, heading, open, find } = mount()
  const other = graph.addPage('Second')
  const zoom = vi.spyOn(editor, 'zoomToSelection')
  await open()
  await editor.switchPage(other.id)
  await find('button', 'Show Caption').onClick!()
  expect(editor.state.currentPageId).toBe(page.id)
  expect([...editor.state.selectedIds]).toEqual([heading.id])
  expect(zoom).toHaveBeenCalledOnce()
  expect(find('dialog')).toBeUndefined()
})

test('typing resolves the issue and survives a save before blur, even across an audit refresh', async () => {
  const { editor, photo, open, find, opener, active } = mount()
  await open()
  const field = find('input', 'Description for Pond')
  field.focus()
  field.onInput!({ target: { value: 'A duck' } })
  await nextTick()
  expect.soft(content(opener)).toBe('1')
  expect.soft(content(find('dialog'))).not.toContain('needs a description')
  await vi.advanceTimersByTimeAsync(1000)
  expect(find('input', 'Description for Pond') === field).toBe(true)
  expect(active() === field).toBe(true)
  expect.soft(field.value).toBe('A duck')
  const target = createDesignEditor().editor
  onTestFinished(() => target.dispose())
  await openFigBytes(target, await serializeDocument(editor))
  const saved = target.graph.getChildren(target.state.currentPageId)[0]!
  expect(getAltText(target.graph.getChildren(saved.id).find(layer => layer.name === 'Pond')!).text).toBe('A duck')
  field.onInput!({ target: { value: ' ' } })
  await nextTick()
  expect(content(opener)).toBe('2')
  expect(getAltText(photo).text).toBe('')
})

test.each(['decorative', 'refresh'])('focus stays inside the dialog when a row goes away on %s', async reason => {
  const { graph, photo, open, find, active } = mount()
  await open()
  const close = active()
  const checkbox = find('input', 'Decorative, Pond')
  checkbox.focus()
  if (reason === 'decorative') checkbox.onChange!({ target: { value: 'on' } })
  else graph.deleteNode(photo.id)
  await vi.advanceTimersByTimeAsync(1000)
  expect(find('input', 'Decorative, Pond')).toBeUndefined()
  expect(active() === close).toBe(true)
})

test.each(['missing', 'reused'])('a stale picture control cannot edit a replacement document with a %s ID', async kind => {
  const { editor, photo, open, find } = mount()
  await open()
  const checkbox = find('input', 'Decorative, Pond')
  const field = find('input', 'Description for Pond')
  const other = createDesignEditor()
  onTestFinished(() => other.editor.dispose())
  const replacement = kind === 'reused'
    ? other.graph.createNodeWithId(photo.id, 'RECTANGLE', other.page.id, { fills: photo.fills })
    : undefined
  editor.replaceGraph(other.graph)
  field.onInput!({ target: { value: 'Stale' } })
  checkbox.onChange!({ target: { value: 'on' } })
  if (replacement) expect(getAltText(replacement)).toEqual({ text: '', decorative: false })
  expect(editor.undo.canUndo).toBe(false)
})
