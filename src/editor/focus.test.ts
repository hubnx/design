// Rule: F6 goes from the canvas to the settings of what is selected, and back, also while text is typed there.
import { afterEach, expect, test, vi } from 'vitest'
import type { Editor } from '../engine/index.ts'
import { leaveField, switchFocus } from './focus.ts'

const editor = (editingTextId: string | null = null) => ({ state: { editingTextId } }) as unknown as Editor

function page(regions: string[]) {
  const went: string[] = []
  const place = (name: string) => ({ name, focus: () => { went.push(name) }, matches: (selector: string) => selector.split(', ').includes(name) })
  const document = {
    body: place('body'), activeElement: null as unknown,
    querySelector(selector: string) {
      const region = ['.easy-selection-bar', '.easy-rail', '#designer-properties', '#right-panel', '.properties-pin'].find(name => selector.startsWith(name))
      if (region) return regions.includes(region) ? place(region) : null
      return place(selector === '.canvas-stage canvas' ? 'canvas' : selector)
    },
  }
  vi.stubGlobal('document', document)
  return { went, from: (name: string) => { document.activeElement = name === 'body' ? document.body : place(name) } }
}
afterEach(() => vi.unstubAllGlobals())

test('from the canvas, the page or typing, F6 goes to the first setting, or to the tools when there is none', () => {
  const { went, from } = page(['.easy-selection-bar', '.easy-rail'])
  for (const name of ['canvas', 'body', '[data-canvas-text-input]']) {
    from(name)
    switchFocus(editor())
  }
  expect(went).toEqual(['.easy-selection-bar', '.easy-selection-bar', '.easy-selection-bar'])
  const bare = page(['.easy-rail'])
  bare.from('canvas')
  switchFocus(editor())
  expect(bare.went).toEqual(['.easy-rail'])
})

test.each([['open', '#designer-properties'], ['folded', '#right-panel'], ['folded at medium width', '.properties-pin']])('in Designer view F6 goes to Properties, %s', (_, place) => {
  const { went, from } = page([place])
  from('canvas')
  switchFocus(editor())
  expect(went).toEqual([place])
})

test('from anywhere else F6 goes back to the canvas, or to the text being typed there', () => {
  const { went, from } = page(['.easy-selection-bar'])
  from('button')
  switchFocus(editor())
  switchFocus(editor('text'))
  expect(went).toEqual(['canvas', '[data-canvas-text-input]'])
})

test('a press on the canvas leaves the field being typed in, but not the one the canvas types through', () => {
  const field = (left: boolean) => ({ matches: vi.fn(() => left), blur: vi.fn() })
  const [typed, other] = [field(true), field(false)]
  for (const activeElement of [typed, other, null]) {
    vi.stubGlobal('document', { activeElement })
    leaveField()
  }
  expect(typed.blur).toHaveBeenCalledOnce()
  expect(typed.matches).toHaveBeenCalledWith('input, select, textarea:not([data-canvas-text-input])')
  expect(other.blur).not.toHaveBeenCalled()
})
