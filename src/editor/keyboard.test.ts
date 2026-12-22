// Rule: while a phone's keyboard covers part of the page, the page says which part is still in sight, and nothing else is taken for a keyboard.
import { expect, onTestFinished, test, vi } from 'vitest'
import { followKeyboard } from './keyboard.ts'

function phone(height = 844) {
  const seen = Object.assign(new EventTarget(), { height, pageTop: 0, scale: 1 })
  const dataset: Record<string, string> = {}
  const styles = new Map<string, string>()
  const style = { setProperty: (name: string, value: string) => styles.set(name, value), removeProperty: (name: string) => styles.delete(name) }
  vi.stubGlobal('window', { innerHeight: height, visualViewport: seen })
  vi.stubGlobal('document', { documentElement: { dataset, style } })
  onTestFinished(() => { vi.unstubAllGlobals() })
  const changed = vi.fn()
  const stop = followKeyboard(changed)
  const see = (part: { height?: number; pageTop?: number; scale?: number }, event = 'resize') => {
    Object.assign(seen, part)
    seen.dispatchEvent(new Event(event))
  }
  return { changed, dataset, styles, see, stop }
}

test('the part above the keyboard is marked, follows the page as it scrolls, and goes with the keyboard', () => {
  const { changed, dataset, styles, see } = phone()
  see({ height: 508 })
  expect(dataset.keyboard).toBe('open')
  expect(Object.fromEntries(styles)).toEqual({ '--visible-top': '0px', '--visible-height': '508px' })
  see({ pageTop: 120 }, 'scroll')
  expect(styles.get('--visible-top')).toBe('120px')
  expect(changed.mock.calls).toEqual([[true]])
  see({ height: 460 })
  see({ height: 844, pageTop: 0 })
  expect(changed.mock.calls).toEqual([[true], [true], [false]])
  expect(dataset).toEqual({})
  expect(styles.size).toBe(0)
})

test('a phone on its side has room for little more than the text', () => {
  const { dataset, see } = phone(390)
  see({ height: 180 })
  expect(dataset.keyboard).toBe('tight')
})

test.each([
  ['a bar of the browser', { height: 760 }],
  ['a pinch', { height: 422, scale: 2 }],
])('%s is no keyboard', (_, part) => {
  const { changed, dataset, see } = phone()
  see(part)
  expect(changed).not.toHaveBeenCalled()
  expect(dataset).toEqual({})
})

test('leaving the editor with the keyboard open leaves the page as it was', () => {
  const { changed, dataset, styles, see, stop } = phone()
  see({ height: 508 })
  stop()
  expect(dataset).toEqual({})
  expect(styles.size).toBe(0)
  see({ height: 400 })
  expect(changed).toHaveBeenCalledTimes(1)
})
