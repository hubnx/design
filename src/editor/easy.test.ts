import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { compileStyle } from 'vue/compiler-sfc'

const css = readFileSync(new URL('./easy.css', import.meta.url), 'utf8')

test('the engine input stays focusable, invisible and out of document flow', () => {
  expect(css).toMatch(/\[data-canvas-text-input\]\s*\{[^}]*position: fixed;[^}]*opacity: 0;/)
})

const sheet = compileStyle({ source: css, filename: 'easy.css', id: 'easy' }).rawResult!.root
const keyboard = ':is([data-keyboard], [data-keyboard-took]):has(.editor-main[data-band="phone"])'
const typing: Record<string, Record<string, string>> = {}
sheet.walkRules(keyboard, group => {
  group.walkRules(rule => {
    const values: Record<string, string> = {}
    rule.walkDecls(({ prop, value }) => { values[prop] = value })
    for (const selector of rule.selectors) typing[selector] = values
  })
})

test('only the retained phone layout hides the rail, unfocused dock and file controls during typing', () => {
  expect(typing['.easy-rail']).toMatchObject({ display: 'none' })
  expect(typing['.easy-panel:not(:focus-within)']).toMatchObject({ display: 'none' })
  expect(typing['.file-controls:not(:focus-within) > :is(.title-field, button)']).toMatchObject({ display: 'none' })
})

test('the accessibility check leaves with the file line it stands in on narrow phones', () => {
  expect(css).toContain('.toolbar-actions > .audit { order: 5; }')
  expect(typing['.audit:not(:focus)']).toMatchObject({ display: 'none' })
})

test('with 260 px above the keyboard the header scrolls away so the field gets the whole panel', () => {
  expect(typing['.easy-panel:focus-within']).toMatchObject({ 'overflow-y': 'auto' })
  expect(typing['.easy-panel:focus-within > .panel-body']).toMatchObject({ flex: 'none', overflow: 'visible' })
})

test('Appearance scrolls as one section, replacing phone settings only while shown', () => {
  const styles: Record<string, Record<string, string>> = {}
  sheet.walkRules(rule => {
    if (!rule.selector.includes('#editor-appearance')) return
    const values: Record<string, string> = {}
    rule.walkDecls(({ prop, value }) => { values[prop] = value })
    styles[rule.selector] = values
  })
  expect(styles['#editor-appearance']).toMatchObject({
    'max-height': 'calc(var(--visible-height, 100dvh) / 3)', 'overflow-y': 'auto',
  })
  expect(styles['#editor-appearance .panel-body']).toMatchObject({ overflow: 'visible' })
  expect(styles['#editor-appearance label']).toMatchObject({ 'min-height': 'var(--touch-min)' })
  expect(styles['#editor-appearance:not([hidden]) ~ .editor-main[data-band="phone"] :is(.easy-selection-bar, .easy-panel, .easy-rail)'])
    .toMatchObject({ display: 'none' })
})

test('canvas controls stack inside the stage so Safe zones cannot cover Find and replace', () => {
  expect(css).toMatch(/\.canvas-stage\s*\{[^}]*isolation: isolate;/)
})

test('the canvas keyboard hint uses the top edge when Safe zones occupies the bottom', () => {
  expect(css).toContain('.safe-zones ~ .canvas-keys { top: var(--space-3); bottom: auto; }')
})

test('the words on saving keep one width from 900 px and on a sideways phone, so they never push a button to a new line', () => {
  const widths: Record<string, string[]> = {}
  sheet.walkRules(/\.save-status$/, rule => {
    const values = new Map<string, string>()
    rule.walkDecls(({ prop, value }) => { values.set(prop, value) })
    if (values.has('width')) widths[rule.selector] = [...widths[rule.selector] ?? [], values.get('width')!]
    if (/\b(1 auto|0 auto)\b/.test(values.get('flex') ?? '')) throw Error(`${rule.selector} takes the width of its words`)
  })
  expect(widths['.file-controls > .save-status']).toEqual(['var(--width-save-mark)', 'var(--width-save-words)'])
  expect(widths['.save-status']).toEqual(['calc(var(--width-save-mark) - var(--space-2))'])
})

test('on a phone the way home stays, and the file has a line of its own that no message can make taller', () => {
  const phone = css.slice(css.indexOf('@media (max-width: 899px)'))
  expect(phone).not.toContain('.topbar-start { display: none; }')
  expect(phone).toContain('.topbar::after { content: ""; order: 4; flex-basis: 100%;')
  expect(phone).toMatch(/\.title-field \{ order: 5; [^}]*min-width: var\(--space-0\);/)
  expect(phone).toContain('.file-controls > :is(.inline-error, .notice-group) { order: 6; flex-basis: 100%; }')
})
