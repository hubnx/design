// @vitest-environment vue-client
import { nextTick, reactive } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { click, findAll, mountComponent, textContent } from '../../tests/helpers/mount-component.ts'
import { leaveField } from './focus.ts'
import SafeZones from './SafeZones.vue'

const engine = vi.hoisted(() => ({ useEditor: vi.fn(), safeZoneChoices: vi.fn(), safeZoneShape: vi.fn() }))
vi.mock('../engine/index.ts', () => engine)

const post = {
  id: 'instagram.post-1x1', label: 'Instagram: Post, square', circle: false,
  source: { host: 'help.instagram.com', checked: '2026-11-29', official: true },
}
const profile = {
  id: 'instagram.profile', label: 'Instagram: Profile picture', circle: true,
  source: { host: 'learn.g2.com', checked: '2026-11-28', official: false },
}

function mount(choices = [post, profile]) {
  const state = reactive({ sceneVersion: 0, zoom: 0.5, panX: 10, panY: 20 })
  engine.useEditor.mockReturnValue({ state })
  engine.safeZoneChoices.mockReturnValue(choices)
  const frame = { x: 100, y: 50, width: 540, height: 540 }
  engine.safeZoneShape.mockImplementation((_, id) => id === profile.id
    ? { frame, circle: frame, covered: [] }
    : { frame, circle: null, covered: [{ ...frame, width: 67.5 }, { ...frame, x: 572.5, width: 67.5 }] })
  const { app, root } = mountComponent(SafeZones)
  onTestFinished(() => { app.unmount(); vi.unstubAllGlobals() })
  const button = () => findAll(root, node => node.tag === 'button')[0]!
  const panel = () => findAll(root, node => node.id === 'safe-zones-panel')[0]
  const overlay = () => findAll(root, node => node.class === 'safe-zone-overlay')[0]
  const radios = () => findAll(root, node => node.type === 'radio')
  const controls = () => findAll(root, node => node.class === 'safe-zones')[0]!
  const status = () => textContent(findAll(root, node => node.role === 'status')[0])
  async function choose(index: number) {
    const radio = radios()[index]!
    const change = radio.onChange as (event: object) => void
    change({ target: radio })
    await nextTick()
  }
  async function open() {
    click(button())
    await nextTick()
  }
  async function focusOut(relatedTarget: { tagName: string } | null) {
    const leave = controls().onFocusout
    if (typeof leave === 'function') leave({ relatedTarget })
    await nextTick()
  }
  return { root, state, button, panel, overlay, radios, controls, status, choose, open, focusOut }
}

test('no matching sizes render nothing, even after a resize back from a matching design', async () => {
  const { root, state, button } = mount([])
  expect(findAll(root, node => !!node.tag)).toEqual([root])
  engine.safeZoneChoices.mockReturnValue([post])
  state.sceneVersion++
  await nextTick()
  expect(textContent(button())).toContain('Safe zones')
  engine.safeZoneChoices.mockReturnValue([])
  state.sceneVersion++
  await nextTick()
  expect(findAll(root, node => !!node.tag)).toEqual([root])
})

test('the labelled panel opens above the button with Off checked and a radio for each choice', async () => {
  const { button, open, panel, radios } = mount()
  expect(button()).toMatchObject({ 'aria-label': 'Safe zones', 'aria-expanded': false, 'aria-controls': 'safe-zones-panel' })
  await open()
  expect(button()['aria-expanded']).toBe(true)
  expect(panel()?.role).toBe('group')
  const heading = findAll(panel()!, node => node.id === panel()?.['aria-labelledby'])[0]
  expect(textContent(heading)).toBe('Show what each app covers')
  expect(radios().map(node => node.checked)).toEqual([true, false, false])
  expect(findAll(panel()!, node => node.tag === 'label').map(node => textContent(node).trim())).toEqual(['Off', post.label, profile.label])
  expect(textContent(panel())).toContain('Keep text and faces out of the shaded parts. The shading is not in your download.')
})

test('the bands track zoom, pan and scene changes until switched off', async () => {
  const { open, choose, overlay, state, status } = mount()
  await open()
  await choose(1)
  expect(status()).toBe('Showing ' + post.label)
  expect(overlay()).toMatchObject({
    'aria-hidden': 'true', fill: 'var(--canvas-stroke-outer)', 'fill-opacity': '0.5',
    stroke: 'var(--canvas-stroke-outer)', 'stroke-width': '3', 'stroke-dasharray': '4 4',
  })
  const outline = findAll(overlay()!, node => node.tag === 'use')[0]!
  expect(outline).toMatchObject({ fill: 'none', stroke: 'var(--canvas-stroke-inner)', 'stroke-width': '1' })
  expect(outline.href).toBe('#' + findAll(overlay()!, node => node.tag === 'g')[0]?.id)
  const bands = () => findAll(overlay()!, node => node.tag === 'rect')
  expect(bands()[0]).toMatchObject({ x: 60, y: 45, width: 33.75, height: 270 })
  expect(bands()[1]?.x).toBe(296.25)
  state.zoom = 2
  await nextTick()
  expect(bands()[0]).toMatchObject({ x: 210, y: 120, width: 135, height: 1080 })
  state.panX = -10
  state.panY = 40
  await nextTick()
  expect(bands()[0]).toMatchObject({ x: 190, y: 140 })
  const moved = { x: 120, y: 100, width: 540, height: 540 }
  engine.safeZoneShape.mockReturnValue({ frame: moved, covered: [moved], circle: null })
  state.sceneVersion++
  await nextTick()
  expect(bands()[0]).toMatchObject({ x: 230, y: 240 })
  await choose(0)
  expect(overlay()).toBeUndefined()
  expect(status()).toBe('Safe zones off')
})

test('the circular cutout uses one even-odd path and only the selected source is shown', async () => {
  const { open, choose, panel, overlay } = mount()
  await open()
  await choose(2)
  const paths = findAll(overlay()!, node => node.tag === 'path')
  expect(paths).toHaveLength(1)
  expect(paths[0]).toMatchObject({ 'fill-rule': 'evenodd' })
  expect(paths[0]?.d).toContain('M 60 45 h 270 v 270 h -270 Z')
  expect(paths[0]?.d).toContain('M 60 180 a 135 135 0 0 1 270 0 a 135 135 0 0 1 -270 0 Z')
  const description = findAll(panel()!, node => node.checked)[0]?.['aria-describedby']
  const source = findAll(panel()!, node => node.id === description)[0]
  expect(textContent(source)).toContain('Source: learn.g2.com, read 2026-11-28')
  expect(textContent(source)).toContain("Not the app's own page")
  await choose(1)
  expect(textContent(panel())).toContain('Source: help.instagram.com, read 2026-11-29')
  expect(textContent(panel())).not.toContain('learn.g2.com')
  expect(textContent(panel())).not.toContain("Not the app's own page")
})

test('a removed choice stays off when it returns', async () => {
  const { open, choose, overlay, state, radios } = mount()
  await open()
  await choose(1)
  expect(overlay()).toBeDefined()
  for (const choices of [[profile], [post, profile]]) {
    engine.safeZoneChoices.mockReturnValue(choices)
    state.sceneVersion++
    await nextTick()
    expect(overlay()).toBeUndefined()
    expect(radios()[0]?.checked).toBe(true)
  }
})

test('focus moves to the button when a choice disappears and to the canvas when the button disappears', async () => {
  const { open, choose, button, controls, state } = mount()
  const canvas = { focus: vi.fn() }
  vi.stubGlobal('document', { querySelector: (selector: string) => selector === '.canvas-stage canvas' ? canvas : null })
  await open()
  await choose(2)
  controls().matches = (selector: string) => selector === ':focus-within'
  button().focus = vi.fn()
  engine.safeZoneChoices.mockReturnValue([post])
  state.sceneVersion++
  await nextTick()
  expect(button().focus).toHaveBeenCalledOnce()
  engine.safeZoneChoices.mockReturnValue([])
  state.sceneVersion++
  await nextTick()
  expect(canvas.focus).toHaveBeenCalledOnce()
})

test('mouse and touch releases stop at the controls before the stage can act on the design', () => {
  const { controls } = mount()
  const parent = vi.fn()
  for (const type of ['mouseup', 'touchend']) {
    const event = new Event(type, { bubbles: true })
    const release = controls()[type === 'mouseup' ? 'onMouseup' : 'onTouchend'] as EventListener
    release(event)
    if (!event.cancelBubble) parent(event)
  }
  expect(parent).not.toHaveBeenCalled()
})

test('tabbing to the canvas clears the panel from the keyboard hint and keeps the shading', async () => {
  const { open, choose, focusOut, panel, overlay, button } = mount()
  await open()
  await choose(1)
  expect(panel()).toBeDefined()
  button().focus = vi.fn()
  await focusOut({ tagName: 'CANVAS' })
  expect(button()['aria-expanded']).toBe(false)
  expect(panel()).toBeUndefined()
  expect(overlay()).toBeDefined()
  expect(button().focus).not.toHaveBeenCalled()
})

test.each(['source', 'hint'])('Escape after clicking the %s stays in Safe zones and closes the panel', async part => {
  const { open, choose, button, controls, panel, radios, overlay, focusOut } = mount()
  await open()
  await choose(1)
  const group = panel()!
  const text = findAll(group, node => part === 'source' ? node.id === 'safe-zone-source' : node.class === 'safe-zone-hint')[0]
  expect(text).toBeDefined()

  const radio = radios()[1]!
  const page = { activeElement: radio, body: { children: [] } }
  vi.stubGlobal('document', page)
  radio.matches = () => true
  radio.blur = () => { page.activeElement = page.body }
  button().focus = () => { page.activeElement = button() }
  // The stage leaves the radio in pointerdown capture, before the click bubbles up from the paragraph.
  leaveField()
  expect(page.activeElement).toBe(page.body)
  await focusOut(null)
  expect(panel()).toBe(group)
  if (typeof group.onClick === 'function') group.onClick({ target: text })
  expect(page.activeElement).toBe(button())
  expect(controls()['data-island-overlay']).toBe('')
  const keydown = controls().onKeydown as (event: object) => void
  keydown({ key: 'Escape', stopPropagation: vi.fn() })
  await nextTick()
  expect(panel()).toBeUndefined()
  expect(overlay()).toBeDefined()
})

test('Escape closes the panel, restores focus and leaves the overlay on', async () => {
  const { open, choose, button, controls, panel, overlay } = mount()
  await open()
  await choose(1)
  expect(panel()).toBeDefined()
  button().focus = vi.fn()
  const keydown = controls().onKeydown as (event: object) => void
  keydown({ key: 'Escape', stopPropagation: vi.fn() })
  await nextTick()
  expect(button().focus).toHaveBeenCalledOnce()
  expect(button()['aria-expanded']).toBe(false)
  expect(panel()).toBeUndefined()
  expect(overlay()).toBeDefined()
})
