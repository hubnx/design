import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const css = readFileSync(new URL('./easy.css', import.meta.url), 'utf8')

test('the engine input stays focusable, invisible and out of document flow', () => {
  expect(css).toMatch(/\[data-canvas-text-input\]\s*\{[^}]*position: fixed;[^}]*opacity: 0;/)
})

test('the phone header drops the brand and gives File a separate row below history and Download', () => {
  const phone = css.slice(css.indexOf('@media (max-width: 899px)'))
  expect(phone).toContain('.topbar-start { display: none; }')
  expect(phone).toContain('.file-controls { order: 1; flex-basis: 100%;')
  expect(phone).toContain('.title-field { min-width: 0;')
})
