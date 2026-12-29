// @vitest-environment vue-client
import { nextTick, reactive } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { click, findAll, mountComponent, textContent } from '../../tests/helpers/mount-component.ts'
import { pageColour, setPageColour, type PageColour } from '../engine/index.ts'
import PageColourField from './PageColour.vue'

const editor = { state: reactive({ sceneVersion: 0 }) }
vi.mock('../engine/index.ts', () => ({ useEditor: () => editor, pageColour: vi.fn(), setPageColour: vi.fn() }))

const solid = { kind: 'solid', hex: '#1e3a8a', locked: false } as const

function mount(colour: PageColour = solid) {
  vi.mocked(pageColour).mockReturnValue(colour)
  vi.mocked(setPageColour).mockReset()
  const { app, root, error } = mountComponent(PageColourField)
  onTestFinished(() => { app.unmount(); vi.restoreAllMocks() })
  const input = () => findAll(root, node => node.tag === 'input')[0]
  function change(hex: string) {
    const field = input()!
    field.value = hex
    const commit = field.onChange as (event: { target: typeof field }) => void
    commit({ target: field })
  }
  return { root, error, input, change }
}

test('the swatch follows scene edits and disappears when the page has no single background', async () => {
  const { root, input } = mount()
  expect(textContent(root)).toContain('Background')
  expect(input()).toMatchObject({ type: 'color', 'aria-label': 'Background colour', value: solid.hex, disabled: false })
  vi.mocked(pageColour).mockReturnValue(null)
  editor.state.sceneVersion++
  await nextTick()
  expect(findAll(root, node => !!node.tag && node !== root)).toHaveLength(0)
  expect(textContent(root)).toBe('')
})

test('a transparent background starts white and commits only the final change', () => {
  const { root, input, change } = mount({ kind: 'none', locked: false })
  expect(textContent(root)).toContain('Transparent')
  expect(input()!.value).toBe('#ffffff')
  expect(input()!.onInput).toBeUndefined()
  change('#345678')
  expect(setPageColour).toHaveBeenCalledExactlyOnceWith(editor, '#345678')
})

test.each([
  ['gradient', 'a gradient'], ['picture', 'a picture'], ['several fills', 'several fills'],
] as const)('the hint replaces the swatch for %s', async (what, hint) => {
  const { root, input } = mount()
  expect(input()).toBeDefined()
  vi.mocked(pageColour).mockReturnValue({ kind: 'other', what })
  editor.state.sceneVersion++
  await nextTick()
  expect(textContent(root)).toContain(`Background is ${hint}`)
  expect(input()).toBeUndefined()
})

test('a locked background explains its disabled swatch', () => {
  const { root, input } = mount({ ...solid, locked: true })
  expect(input()).toMatchObject({ disabled: true, value: solid.hex })
  expect(textContent(root)).toContain('Locked')
})

test('failure restores the swatch and Retry applies the chosen colour again', async () => {
  const { root, change, input, error } = mount()
  const report = vi.spyOn(console, 'error').mockImplementation(() => {})
  const failure = new Error('Edit failed')
  vi.mocked(setPageColour).mockImplementationOnce(() => { throw failure })
  change('#123456')
  await nextTick()
  expect(report).toHaveBeenCalledWith('design.page_colour.failed', failure)
  expect(error()).toContain('Couldn’t change the background.')
  expect(input()!.value).toBe(solid.hex)
  const focus = vi.fn()
  input()!.focus = focus
  vi.mocked(setPageColour).mockImplementationOnce(() => { editor.state.sceneVersion++ })
  await click(findAll(root, node => node.tag === 'button' && textContent(node) === 'Retry')[0]!)
  await nextTick()
  expect(vi.mocked(setPageColour).mock.calls).toEqual([[editor, '#123456'], [editor, '#123456']])
  expect(error()).toBe('')
  expect(focus).toHaveBeenCalledOnce()
})

test('a failed choice cannot be retried on a different scene', async () => {
  const { change, error } = mount()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(setPageColour).mockImplementationOnce(() => { throw new Error('Edit failed') })
  change('#123456')
  await nextTick()
  expect(error()).toContain('Retry')
  editor.state.sceneVersion++
  await nextTick()
  expect(error()).toBe('')
})
