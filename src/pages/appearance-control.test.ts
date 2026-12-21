import { expect, test, vi } from 'vitest'
import { appearanceBrowser } from '../../tests/helpers/appearance.ts'

test('the footer popup restores choices, saves changes immediately and returns focus on Escape', async () => {
  const { root, saved, storage } = appearanceBrowser()
  storage.setItem('hubnx-design:appearance', JSON.stringify({ theme: 'light', uiSize: 'standard', contrast: 'system' }))
  const trigger = Object.assign(new EventTarget(), { focus: vi.fn() })
  class Dialog extends EventTarget {
    open = false
    innerHTML = ''
    setAttribute = vi.fn()
    showModal() { this.open = true }
    close() {
      this.open = false
      this.dispatchEvent(new Event('close'))
    }
    // Native dialogs translate Escape into a cancelable close request.
    escape() {
      if (this.dispatchEvent(new Event('cancel', { cancelable: true }))) this.close()
    }
    change(name: string, value: string, checked = true) {
      const event = new Event('change')
      Object.defineProperty(event, 'target', { value: { name, value, checked } })
      this.dispatchEvent(event)
    }
  }
  const dialog = new Dialog()
  vi.stubGlobal('HTMLDialogElement', Dialog)
  Object.assign(document, {
    querySelector: (selector: string) => selector === '[data-appearance-open]' ? trigger : null,
    createElement: (tag: string) => tag === 'dialog' ? dialog : null,
    body: { append: vi.fn() },
  })
  await import('./appearance-control.ts')
  expect(dialog.open).toBe(false)
  trigger.dispatchEvent(new Event('click'))
  expect(dialog.open).toBe(true)
  expect(document.body.append).toHaveBeenCalledWith(dialog)
  expect(dialog.innerHTML).toContain('name="theme" value="light" checked')
  expect(dialog.innerHTML).toContain('data-close')
  expect(dialog.innerHTML).toContain('More contrast')
  for (const text of ['Standard 100%', 'Large 115%', 'Largest 130%']) expect(dialog.innerHTML).toContain(text)

  dialog.change('theme', 'dark')
  expect(root()['data-theme']).toBe('dark')
  expect(saved().theme).toBe('dark')
  dialog.change('contrast', 'on')
  expect(root()['data-contrast']).toBe('more')
  expect(saved().contrast).toBe('more')
  dialog.change('uiSize', 'large')
  expect(root()['data-ui-size']).toBe('large')
  expect(saved()).toEqual({ theme: 'dark', contrast: 'more', uiSize: 'large' })
  dialog.change('contrast', 'on', false)
  dialog.change('theme', 'system')
  expect(root()).toEqual({ 'data-ui-size': 'large' })
  expect(saved()).toEqual({ theme: 'system', contrast: 'system', uiSize: 'large' })
  dialog.escape()
  expect(dialog.open).toBe(false)
  expect(trigger.focus).toHaveBeenCalledOnce()
})
