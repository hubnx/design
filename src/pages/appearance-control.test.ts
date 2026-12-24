import { readFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'
import { appearanceBrowser, appearanceInputs, checkboxStyles } from '../../tests/helpers/appearance.ts'

test('More contrast uses the page and edge when off and an on-accent tick when on', () => {
  const css = readFileSync(new URL('./appearance-control.css', import.meta.url), 'utf8')
  const checkbox = checkboxStyles(css)
  expect(checkbox('')).toMatchObject({
    appearance: 'none', background: 'var(--page)', border: 'var(--stroke-width) solid var(--edge)',
    'border-radius': 'var(--space-1)',
  })
  expect(checkbox(':checked')).toMatchObject({ background: 'var(--accent)', color: 'var(--on-accent)' })
  expect(checkbox(':checked::before').content).toContain('✓')
})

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
  }
  const dialog = new Dialog()
  vi.stubGlobal('HTMLDialogElement', Dialog)
  vi.stubGlobal('navigator', {}) // Browsers without Web Locks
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

  const inputs = appearanceInputs(dialog.innerHTML)
  function change(label: string, checked = true) {
    const input = inputs.get(label)
    expect(input, label).toBeDefined()
    const event = new Event('change')
    Object.defineProperty(event, 'target', { value: { ...input, checked } })
    dialog.dispatchEvent(event)
  }

  change('Dark')
  expect(root()['data-theme']).toBe('dark')
  expect(saved().theme).toBe('dark')
  change('More contrast')
  expect(root()['data-contrast']).toBe('more')
  expect(saved().contrast).toBe('more')
  // Another tab changed the theme while this dialog was open.
  storage.setItem('hubnx-design:appearance', JSON.stringify({ ...saved(), theme: 'light' }))
  change('Large 115%')
  expect(root()['data-ui-size']).toBe('large')
  expect(saved()).toEqual({ theme: 'light', contrast: 'more', uiSize: 'large' })
  change('More contrast', false)
  change('System')
  expect(root()).toEqual({ 'data-ui-size': 'large' })
  expect(saved()).toEqual({ theme: 'system', contrast: 'system', uiSize: 'large' })
  dialog.escape()
  expect(dialog.open).toBe(false)
  expect(trigger.focus).toHaveBeenCalledOnce()
})
