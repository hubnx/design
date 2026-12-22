import { expect, test } from 'vitest'
import { vRove } from './rove.ts'

function fake(rows: string[][]) {
  const focused: string[] = []
  const listeners: Record<string, (event: unknown) => void> = {}
  const made = rows.map((row, r) => row.map((col) => {
    const attrs: Record<string, string> = { 'data-rove': col }
    const item = {
      id: `${col}${r}`, attrs,
      getAttribute: (name: string) => attrs[name] ?? null,
      setAttribute: (name: string, value: string) => { attrs[name] = value },
      focus: () => { focused.push(item.id) },
    }
    return item
  }))
  const root = {
    querySelectorAll: (selector: string) => selector === '[data-rove-row]'
      ? (made.length > 1 ? made.map((row) => ({ querySelectorAll: () => row })) : [])
      : made.flat(),
    addEventListener: (type: string, fn: (event: unknown) => void) => { listeners[type] = fn },
  }
  ;vRove.mounted!(root as unknown as HTMLElement, null!, null!, null!)
  const items = made.flat()
  const press = (id: string, key: string) => {
    focused.length = 0
    listeners.keydown!({ key, target: items.find((item) => item.id === id), preventDefault() {} })
    return focused[0]
  }
  const stops = () => items.filter((item) => item.attrs.tabindex === '0').map((item) => item.id)
  return { press, stops }
}

test('a toolbar is one Tab stop that arrows, Home and End move along', () => {
  const bar = fake([['a', 'b', 'c']])
  expect(bar.stops()).toEqual(['a0'])
  expect(bar.press('a0', 'ArrowRight')).toBe('b0')
  expect(bar.stops()).toEqual(['b0'])
  expect(bar.press('b0', 'End')).toBe('c0')
  expect(bar.press('c0', 'Home')).toBe('a0')
  expect(bar.press('a0', 'ArrowLeft')).toBeUndefined()
  expect(bar.press('a0', 'ArrowDown')).toBeUndefined()
})

test('a list moves between rows with Up and Down, and along a row with Left and Right', () => {
  const list = fake([['eye', 'name'], ['open', 'eye', 'name'], ['eye', 'name']])
  expect(list.press('name0', 'ArrowDown')).toBe('name1')
  expect(list.press('name1', 'ArrowLeft')).toBe('eye1')
  expect(list.press('open1', 'ArrowUp')).toBe('name0')
  expect(list.press('eye0', 'End')).toBe('eye2')
  expect(list.press('eye2', 'Home')).toBe('eye0')
  expect(list.stops()).toEqual(['eye0'])
})
