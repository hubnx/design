import { expect, onTestFinished, test, vi } from 'vitest'
import { createViewController } from './view.ts'
import { isPhoneViewport, keyboardTookHeight } from './viewport.ts'

const upright = { width: 412, height: 660 }
const lower = { width: 412, height: 365 }
const typing = { touch: true, field: true }

test('only a keyboard shortening the same upright layout keeps the tools below the canvas', () => {
  expect(keyboardTookHeight(upright, lower, typing)).toBe(true)
  expect(keyboardTookHeight(upright, upright, typing)).toBe(false)
  expect(keyboardTookHeight(upright, lower, { ...typing, touch: false })).toBe(false)
  expect(keyboardTookHeight(upright, lower, { ...typing, field: false })).toBe(false)
  expect(keyboardTookHeight(upright, { width: 660, height: 412 }, typing)).toBe(false)
  expect(keyboardTookHeight(lower, { ...lower, height: 240 }, typing)).toBe(false)
  expect(keyboardTookHeight({ width: 1024, height: 768 }, { width: 1024, height: 390 }, typing)).toBe(true)
})

test('a tablet keeps its docks throughout a keyboard animation, then honours a real turn', () => {
  const attributes = new Set<string>()
  const root = {
    toggleAttribute(name: string, on: boolean) { if (on) attributes.add(name); else attributes.delete(name) },
    hasAttribute: (name: string) => attributes.has(name),
  }
  const screen = Object.assign(new EventTarget(), { innerWidth: 1024, innerHeight: 768 })
  const textarea = { closest: (selector: string) => selector.includes('textarea') ? textarea : null }
  vi.stubEnv('PHONE', 'true')
  vi.stubGlobal('window', screen)
  vi.stubGlobal('document', { documentElement: root, activeElement: textarea })
  vi.stubGlobal('navigator', { maxTouchPoints: 5 })
  const view = createViewController({ storage: null })
  onTestFinished(() => { view.dispose(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })
  view.choose('designer')
  function resize(width: number, height: number) {
    Object.assign(screen, { innerWidth: width, innerHeight: height })
    screen.dispatchEvent(new Event('resize'))
  }
  for (const height of [610, 395, 365, 415]) {
    resize(1024, height)
    expect(attributes.has('data-keyboard-took')).toBe(true)
    expect(view.effective).toBe('designer')
    expect(isPhoneViewport()).toBe(false)
  }
  resize(1024, 768)
  expect(attributes.size).toBe(0)
  resize(1024, 365)
  expect(attributes.has('data-keyboard-took')).toBe(true)
  resize(880, 412)
  expect(attributes.size).toBe(0)
  expect(view.effective).toBe('easy')
})
