import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const css = readFileSync(new URL('./easy.css', import.meta.url), 'utf8')

test('the engine input stays focusable, invisible and out of document flow', () => {
  expect(css).toMatch(/\[data-canvas-text-input\]\s*\{[^}]*position: fixed;[^}]*opacity: 0;/)
})

test('canvas controls stack inside the stage so Safe zones cannot cover Find and replace', () => {
  expect(css).toMatch(/\.canvas-stage\s*\{[^}]*isolation: isolate;/)
})

test('the canvas keyboard hint uses the top edge when Safe zones occupies the bottom', () => {
  expect(css).toContain('.safe-zones ~ .canvas-keys { top: var(--space-3); bottom: auto; }')
})

test('on a phone the way home stays, and the file has a line of its own that no message can make taller', () => {
  const phone = css.slice(css.indexOf('@media (max-width: 899px)'))
  expect(phone).not.toContain('.topbar-start { display: none; }')
  expect(phone).toContain('.topbar::after { content: ""; order: 4; flex-basis: 100%;')
  expect(phone).toMatch(/\.title-field \{ order: 5; [^}]*min-width: var\(--space-0\);/)
  expect(phone).toContain('.file-controls > :is(.inline-error, .notice-group) { order: 6; flex-basis: 100%; }')
})
