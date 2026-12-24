// @vitest-environment vue-client
import { createRenderer, nextTick } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { appearanceBrowser } from '../../tests/helpers/appearance.ts'
import AppearancePanel from './AppearancePanel.vue'

class Control extends EventTarget {
  name = ''
  value = ''
  checked = false
}

function mountPanel() {
  const inputs: Control[] = []
  const win = new EventTarget()
  vi.stubGlobal('window', win)
  const renderer = createRenderer<Control, Control>({
    createElement(tag) {
      const element = new Control()
      if (tag === 'input') inputs.push(element)
      return element
    },
    patchProp(element, key, _, value) {
      // Match the DOM renderer's checkbox values for v-model.
      const property = key === 'true-value' ? '_trueValue' : key === 'false-value' ? '_falseValue' : key
      Reflect.set(element, property, value)
    },
    createText: () => new Control(), createComment: () => new Control(),
    setText() {}, setElementText() {}, insert() {}, remove() {},
    parentNode: () => null, nextSibling: () => null,
  })
  const app = renderer.createApp(AppearancePanel)
  app.mount(new Control())
  onTestFinished(() => app.unmount())
  return {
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
  const { input } = mountPanel()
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
  expect(saved()).toEqual({ theme: 'light', contrast: 'more', uiSize: 'largest' })
  checkbox.checked = false
  checkbox.dispatchEvent(new Event('change'))
  await nextTick()
  expect(saved().contrast).toBe('system')
  expect(root()).not.toHaveProperty('data-contrast')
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
