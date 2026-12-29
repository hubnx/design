// @vitest-environment vue-client
import { createRenderer, h, nextTick, reactive } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { appearanceBrowser } from '../../tests/helpers/appearance.ts'
import { applyAppearancePrefs, loadAppearancePrefs } from '../styles/appearance.ts'
import AppearancePanel from './AppearancePanel.vue'

class Control extends EventTarget {
  name = ''
  value = ''
  checked = false
  role = ''
  text = ''
}

function mountPanel() {
  const inputs: Control[] = []
  const elements: Control[] = []
  const win = new EventTarget()
  vi.stubGlobal('window', win)
  const renderer = createRenderer<Control, Control>({
    createElement(tag) {
      const element = new Control()
      elements.push(element)
      if (tag === 'input') inputs.push(element)
      return element
    },
    patchProp(element, key, _, value) {
      // Match the DOM renderer's checkbox values for v-model.
      const property = key === 'true-value' ? '_trueValue' : key === 'false-value' ? '_falseValue' : key
      Reflect.set(element, property, value)
    },
    createText: () => new Control(), createComment: () => new Control(),
    setText() {}, setElementText(node, text) { node.text = text }, insert() {}, remove() {},
    parentNode: () => null, nextSibling: () => null,
  })
  const sizeChange = vi.fn()
  const props = reactive({ shortcutsDisabled: false })
  const app = renderer.createApp(() => h(AppearancePanel, { ...props, onSizeChange: sizeChange }))
  app.mount(new Control())
  onTestFinished(() => app.unmount())
  return {
    sizeChange, props,
    feedback: () => elements.filter(node => node.role === 'status').map(node => node.text),
    input: (name: string, value = '') => inputs.find(input => input.name === name && input.value === value)!,
    shortcut(code: string, modifiers = { ctrlKey: true, metaKey: false }, target?: object) {
      const event = Object.assign(new Event('keydown', { cancelable: true }), {
        code, altKey: true, shiftKey: true, ...modifiers,
      })
      if (target) Object.defineProperty(event, 'target', { value: target })
      win.dispatchEvent(event)
      return event.defaultPrevented
    },
  }
}

test('the panel starts with saved choices and applies and persists each change', async () => {
  const { storage, root, saved } = appearanceBrowser()
  storage.setItem('hubnx-design:appearance', JSON.stringify({ theme: 'dark', contrast: 'system', uiSize: 'large' }))
  const { input, sizeChange } = mountPanel()
  expect(input('theme', 'dark').checked).toBe(true)
  expect(input('uiSize', 'large').checked).toBe(true)
  input('theme', 'light').dispatchEvent(new Event('change'))
  await nextTick()
  expect(saved().theme).toBe('light')
  expect(root()['data-theme']).toBe('light')
  const checkbox = input('contrast')
  checkbox.checked = true
  checkbox.dispatchEvent(new Event('change'))
  await nextTick()
  expect(saved().contrast).toBe('more')
  expect(root()['data-contrast']).toBe('more')
  input('uiSize', 'largest').dispatchEvent(new Event('change'))
  await nextTick()
  expect(root()['data-ui-size']).toBe('largest')
  expect(sizeChange).toHaveBeenCalledExactlyOnceWith('largest')
  expect(saved()).toEqual({ theme: 'light', contrast: 'more', uiSize: 'largest' })
  checkbox.checked = false
  checkbox.dispatchEvent(new Event('change'))
  await nextTick()
  expect(saved().contrast).toBe('system')
  expect(root()).not.toHaveProperty('data-contrast')
})

test('first open shows the settings applied at page load and changing Theme leaves another tab’s size alone', async () => {
  const { storage, saved, root } = appearanceBrowser()
  const key = 'hubnx-design:appearance'
  storage.setItem(key, JSON.stringify({ theme: 'light', contrast: 'more', uiSize: 'large' }))
  applyAppearancePrefs(loadAppearancePrefs())
  const other = { theme: 'system', contrast: 'system', uiSize: 'largest' }
  storage.setItem(key, JSON.stringify(other))
  const { input, sizeChange } = mountPanel()
  expect(input('uiSize', 'large').checked).toBe(true)
  expect(input('theme', 'light').checked).toBe(true)
  expect(input('contrast').checked).toBe(true)
  input('theme', 'dark').dispatchEvent(new Event('change'))
  await nextTick()
  expect(root()).toEqual({ 'data-theme': 'dark', 'data-contrast': 'more', 'data-ui-size': 'large' })
  expect(sizeChange).not.toHaveBeenCalled()
  expect(saved()).toEqual({ ...other, theme: 'dark' })
})

const warning = 'This change applies here. Allow storage to keep it next time.'
const saving = 'Saving appearance…'

test('blocked writes keep the live choices and each warning stays until its own setting saves', async () => {
  const { storage, saved, root } = appearanceBrowser()
  const log = vi.spyOn(console, 'warn').mockImplementation(() => {})
  onTestFinished(() => vi.restoreAllMocks())
  const blocked = vi.spyOn(storage, 'setItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError') })
  const { input, feedback, sizeChange } = mountPanel()
  input('theme', 'dark').dispatchEvent(new Event('change'))
  input('uiSize', 'large').dispatchEvent(new Event('change'))
  await nextTick()
  expect(root()).toEqual({ 'data-theme': 'dark', 'data-ui-size': 'large' })
  expect(input('theme', 'dark').checked).toBe(true)
  await vi.waitFor(() => expect(feedback()).toEqual([warning, warning, '']), { timeout: 10_000 })
  expect(log).toHaveBeenCalledTimes(2)
  expect(sizeChange).toHaveBeenCalledExactlyOnceWith('large')
  expect(saved()).toBeNull()
  const contrast = input('contrast')
  contrast.checked = true
  contrast.dispatchEvent(new Event('change'))
  await vi.waitFor(() => expect(feedback()).toEqual([warning, warning, warning]), { timeout: 10_000 })
  expect(root()['data-contrast']).toBe('more')
  blocked.mockRestore()
  await navigator.locks.request('hubnx-design:appearance', async () => {
    input('theme', 'light').dispatchEvent(new Event('change'))
    await nextTick()
    expect(root()['data-theme']).toBe('light')
    expect(feedback()).toEqual([warning, warning, warning])
  })
  await vi.waitFor(() => expect(feedback()).toEqual(['', warning, warning]), { timeout: 10_000 })
  expect(saved()).toEqual({ theme: 'light', contrast: 'system', uiSize: 'standard' })
  expect(root()['data-ui-size']).toBe('large')
  contrast.checked = false
  contrast.dispatchEvent(new Event('change'))
  await vi.waitFor(() => expect(feedback()).toEqual(['', warning, '']), { timeout: 10_000 })
  input('uiSize', 'largest').dispatchEvent(new Event('change'))
  await vi.waitFor(() => expect(feedback()).toEqual(['', '', '']), { timeout: 10_000 })
  expect(saved().uiSize).toBe('largest')
})

test.each(['dark', 'light'])('a delayed answer cannot change feedback when only %s fails', async blockedTheme => {
  const { storage, saved, root } = appearanceBrowser()
  vi.useFakeTimers()
  const release = Promise.withResolvers<void>()
  onTestFinished(() => { release.resolve(); vi.useRealTimers(); vi.restoreAllMocks() })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const write = storage.setItem
  vi.spyOn(storage, 'setItem').mockImplementation((key, value) => {
    if (JSON.parse(value).theme === blockedTheme) throw new DOMException('Blocked', 'SecurityError')
    return write(key, value)
  })
  // Delay just the reply. Another choice can already have the lock and finish writing.
  const request = navigator.locks.request.bind(navigator.locks)
  vi.spyOn(navigator.locks, 'request').mockImplementation(async (key, save) => {
    const theme = root()['data-theme']
    try { return await request(key, save) }
    finally { if (theme === 'dark') await release.promise }
  })
  const { input, feedback } = mountPanel()
  input('theme', 'dark').dispatchEvent(new Event('change'))
  await nextTick()
  await vi.advanceTimersByTimeAsync(299)
  const before = feedback()
  await vi.advanceTimersByTimeAsync(1)
  expect(feedback()).toEqual([saving, '', ''])
  expect(before).toEqual(['', '', ''])
  input('theme', 'light').dispatchEvent(new Event('change'))
  await vi.advanceTimersByTimeAsync(0)
  const latest = blockedTheme === 'light' ? warning : ''
  expect(feedback()).toEqual([latest, '', ''])
  release.resolve()
  await vi.advanceTimersByTimeAsync(300)
  expect(feedback()).toEqual([latest, '', ''])
  expect(root()['data-theme']).toBe('light')
  expect(saved().theme).toBe(blockedTheme === 'light' ? 'dark' : 'light')
})

test('the size shortcut leaves dialogs and a closed panel alone, and works again on return', async () => {
  const { saved } = appearanceBrowser()
  const { shortcut, props } = mountPanel()
  expect(shortcut('Equal')).toBe(true)
  await nextTick()
  expect(saved().uiSize).toBe('large')
  const dialog = { closest: (selector: string) => selector.includes('dialog') ? dialog : null }
  expect(shortcut('Equal', undefined, dialog)).toBe(false)
  props.shortcutsDisabled = true
  await nextTick()
  expect(shortcut('Digit0')).toBe(false)
  props.shortcutsDisabled = false
  await nextTick()
  expect(saved().uiSize).toBe('large')
  expect(shortcut('Equal')).toBe(true)
  await nextTick()
  expect(saved().uiSize).toBe('largest')
})

test('an interface size shortcut keeps another tab’s saved theme', async () => {
  const { storage, saved } = appearanceBrowser()
  const { shortcut } = mountPanel()
  storage.setItem('hubnx-design:appearance', JSON.stringify({ theme: 'dark', uiSize: 'standard', contrast: 'more' }))
  shortcut('Equal')
  await nextTick()
  expect(saved()).toEqual({ theme: 'dark', contrast: 'more', uiSize: 'large' })
})

test.each(['input', 'textarea', '[contenteditable]'])('size shortcuts leave typing in %s alone', async field => {
  const { saved } = appearanceBrowser()
  const { shortcut } = mountPanel()
  const target = { closest: (selector: string) => selector.includes(field) ? target : null }
  expect(shortcut('Equal', undefined, target)).toBe(false)
  await nextTick()
  expect(saved()).toBeNull()
})

test('Alt+Shift+Mod steps through sizes without wrapping and 0 resets to Standard', async () => {
  const { root, saved } = appearanceBrowser()
  const { shortcut, input } = mountPanel()
  expect(shortcut('Equal', { ctrlKey: false, metaKey: false })).toBe(false)
  expect(shortcut('KeyA')).toBe(false)
  expect(shortcut('Equal', { ctrlKey: false, metaKey: true })).toBe(true)
  await nextTick()
  expect(input('uiSize', 'large').checked).toBe(true)
  for (const [key, size] of [['Equal', 'largest'], ['Equal', 'largest'], ['Minus', 'large'],
    ['Digit0', 'standard'], ['Minus', 'standard']]) {
    expect(shortcut(key)).toBe(true)
    await nextTick()
    expect(saved().uiSize).toBe(size)
    expect(root()['data-ui-size']).toBe(size)
    expect(input('uiSize', size).checked).toBe(true)
  }
})
