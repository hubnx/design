// @vitest-environment vue-client
import { h, inject, nextTick, provide } from 'vue'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import { click, findAll, mountComponent } from '../../tests/helpers/mount-component.ts'
import KeyboardShortcuts from './KeyboardShortcuts.vue'

const engine = vi.hoisted(() => ({ useEditor: vi.fn(), shortcutGroups: vi.fn(() => []) }))
vi.mock('../engine/index.ts', () => engine)

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

function mount() {
  const state = { editingTextId: null as string | null }
  // Like the engine, look up the editor from the parent component when the key is pressed.
  engine.useEditor.mockImplementation(() => inject('editor'))
  const { app, root } = mountComponent({ setup() {
    provide('editor', { state })
    return () => h(KeyboardShortcuts)
  } })
  const dialog = () => findAll(root, node => node.tag === 'dialog')[0]
  const button = findAll(root, node => node.tag === 'button')[0]!
  return { app, state, dialog, button }
}

function press(init: KeyboardEventInit = {}, inside?: string) {
  const event = Object.assign(new Event('keydown', { cancelable: true }), { key: '?', ...init })
  if (inside) Object.defineProperty(event, 'target', {
    value: { closest: (selector: string) => selector.split(', ').includes(inside) ? {} : null },
  })
  window.dispatchEvent(event)
  return event
}

test('the keyboard button opens a modal and the native close event removes it', async () => {
  vi.stubGlobal('window', new EventTarget())
  const { app, button, dialog } = mount()
  onTestFinished(() => app.unmount())
  expect(button).toMatchObject({
    'aria-label': 'Keyboard shortcuts', 'aria-keyshortcuts': '?', 'aria-haspopup': 'dialog', title: 'Keyboard shortcuts (?)',
  })
  await click(button)
  expect(dialog()?.open).toBe(true)
  expect(engine.useEditor).not.toHaveBeenCalled()
  ;(dialog()!.onClose as () => void)()
  await nextTick()
  expect(dialog()).toBeUndefined()
})

test('? opens the modal even with Shift and stops handling keys after unmount', async () => {
  vi.stubGlobal('window', new EventTarget())
  const { app, dialog } = mount()
  expect(engine.useEditor).not.toHaveBeenCalled()
  expect(press({ shiftKey: true }).defaultPrevented).toBe(true)
  await nextTick()
  expect(dialog()?.open).toBe(true)
  app.unmount()
  expect(press().defaultPrevented).toBe(false)
})

test('fields, other dialogs, modified keys and canvas text keep their own input', async () => {
  vi.stubGlobal('window', new EventTarget())
  const { app, state, dialog } = mount()
  onTestFinished(() => app.unmount())
  for (const inside of ['input', 'textarea', 'select', '[contenteditable]', 'dialog']) {
    expect(press({}, inside).defaultPrevented, inside).toBe(false)
  }
  for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { key: '/' }]) {
    expect(press(init).defaultPrevented).toBe(false)
  }
  state.editingTextId = 'title'
  expect(press().defaultPrevented).toBe(false)
  await nextTick()
  expect(dialog()).toBeUndefined()
  state.editingTextId = null
  expect(press().defaultPrevented).toBe(true)
  await nextTick()
  expect(dialog()?.open).toBe(true)
})

test('the header still mounts without window listeners', () => {
  vi.stubGlobal('window', {})
  const { app, button } = mount()
  expect(button['aria-label']).toBe('Keyboard shortcuts')
  app.unmount()
})
