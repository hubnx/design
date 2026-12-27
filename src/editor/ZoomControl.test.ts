// @vitest-environment vue-client
import { nextTick, reactive } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { click, findAll, mountComponent, textContent } from '../../tests/helpers/mount-component.ts'
import ZoomControl from './ZoomControl.vue'

const useEditor = vi.hoisted(() => vi.fn())
vi.mock('../engine/index.ts', () => ({ useEditor }))

function mountZoom() {
  const editor = { state: reactive({ zoom: 0.5 }), zoomToLevel: vi.fn(), zoomTo100: vi.fn(), zoomToFit: vi.fn() }
  useEditor.mockReturnValue(editor)
  const { app, root } = mountComponent(ZoomControl)
  onTestFinished(() => {
    app.unmount()
    vi.restoreAllMocks()
  })
  const group = findAll(root, node => node.role === 'group' && node['aria-label'] === 'Zoom')[0]!
  const buttons = findAll(group, node => node.tag === 'button')
  return { editor, group, buttons }
}

test('the visible and spoken percentage follow changes to the viewport', async () => {
  const { editor, buttons } = mountZoom()
  const percentage = buttons[1]!
  expect(textContent(percentage)).toBe('50%')
  expect(percentage['aria-label']).toBe('Zoom to 100 percent, now 50 percent')
  editor.state.zoom = 0.74
  await nextTick()
  expect(textContent(percentage)).toBe('74%')
  expect(percentage['aria-label']).toBe('Zoom to 100 percent, now 74 percent')
})

test('the four buttons zoom out, reset, zoom in and fit in reading order', () => {
  const { editor, buttons } = mountZoom()
  expect(buttons.map(button => button['aria-label'])).toEqual([
    'Zoom out', 'Zoom to 100 percent, now 50 percent', 'Zoom in', 'Fit the whole design',
  ])
  expect(textContent(buttons[3])).toBe('Fit')
  click(buttons[0]!)
  expect(editor.zoomToLevel).toHaveBeenCalledExactlyOnceWith(0.4)
  click(buttons[1]!)
  expect(editor.zoomTo100).toHaveBeenCalledOnce()
  click(buttons[2]!)
  expect(editor.zoomToLevel).toHaveBeenNthCalledWith(2, 0.625)
  click(buttons[3]!)
  expect(editor.zoomToFit).toHaveBeenCalledOnce()
})

test.each(['onMouseup', 'onTouchend'])('%s stops before the stage can select or edit text underneath', handler => {
  const { group } = mountZoom()
  const stopPropagation = vi.fn()
  const release = group[handler] as (event: { stopPropagation: () => void }) => void
  release({ stopPropagation })
  expect(stopPropagation).toHaveBeenCalledOnce()
})

test('a failed Fit logs once and shows an alert until the next successful press', async () => {
  const { editor, group, buttons } = mountZoom()
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const failure = new Error('Fit failed')
  editor.zoomToFit.mockImplementationOnce(() => { throw failure })
  const alerts = () => findAll(group, node => node.role === 'alert')
  click(buttons[3]!)
  await nextTick()
  expect(log).toHaveBeenCalledExactlyOnceWith('design.zoom.failed', failure)
  expect(textContent(alerts()[0])).toContain('Couldn’t zoom.')
  expect(findAll(alerts()[0]!, node => node.tag === 'svg')).toHaveLength(1)
  click(buttons[3]!)
  await nextTick()
  expect(editor.zoomToFit).toHaveBeenCalledTimes(2)
  expect(alerts()).toHaveLength(0)
})
