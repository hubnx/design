import { describe, expect, test, vi } from 'vitest'
import { createDesignEditor } from '../engine/index.ts'
import { installEasyInput } from './easy-input.ts'
import { isPhoneViewport } from './viewport.ts'

/** Minimal DOM-like two-node target (stage parent -> canvas child) with real capture -> target -> bubble ordering. */
function createStagePair(rect: { left: number; top: number; width: number; height: number }) {
  type Listener = { fn: EventListener; capture: boolean }
  const stageListeners = new Map<string, Listener[]>()
  const canvasListeners = new Map<string, Listener[]>()

  const add = (map: Map<string, Listener[]>) => (type: string, fn: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture)
    const list = map.get(type) ?? []
    list.push({ fn: typeof fn === 'function' ? fn : fn.handleEvent.bind(fn), capture })
    map.set(type, list)
  }
  const remove = (map: Map<string, Listener[]>) => (type: string, fn: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture)
    const targetFn = typeof fn === 'function' ? fn : fn.handleEvent.bind(fn)
    const list = map.get(type)
    if (!list) return
    const index = list.findIndex((entry) => entry.fn === targetFn && entry.capture === capture)
    if (index >= 0) list.splice(index, 1)
  }

  const canvas = {
    getBoundingClientRect: () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON: () => rect }) as DOMRect,
    addEventListener: add(canvasListeners),
    removeEventListener: remove(canvasListeners),
    dispatchEvent: () => true,
  }
  const stage = {
    querySelector: (selector: string) => (selector === 'canvas' ? (canvas as unknown as Element) : null),
    addEventListener: add(stageListeners),
    removeEventListener: remove(stageListeners),
    dispatchEvent: () => true,
  }

  function fire(type: string, init: Record<string, unknown> = {}) {
    const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), init)
    for (const entry of [...(stageListeners.get(type) ?? [])]) if (entry.capture) entry.fn(event)
    if (event.cancelBubble) return event
    for (const entry of [...(canvasListeners.get(type) ?? [])]) entry.fn(event)
    for (const entry of [...(stageListeners.get(type) ?? [])]) if (!entry.capture) entry.fn(event)
    return event
  }

  return { stage, canvas, fire }
}

function createNestedFixture() {
  const { editor, graph, page } = createDesignEditor()
  const frame = graph.createNode('FRAME', page.id, { name: 'Card', x: 0, y: 0, width: 400, height: 300 })
  const group = graph.createNode('GROUP', frame.id, { name: 'Header', x: 20, y: 20, width: 320, height: 140 })
  const title = graph.createNode('TEXT', group.id, { name: 'Title', x: 10, y: 10, width: 200, height: 40, text: 'Bake sale' })
  const subtitle = graph.createNode('TEXT', group.id, { name: 'Subtitle', x: 10, y: 70, width: 200, height: 40, text: 'Saturday 10am' })
  const lockedText = graph.createNode('TEXT', group.id, { name: 'Legal', x: 10, y: 120, width: 200, height: 20, text: 'Locked', locked: true })
  const lockedGroup = graph.createNode('GROUP', frame.id, { name: 'Locked group', x: 20, y: 180, width: 200, height: 60, locked: true })
  const textInLockedGroup = graph.createNode('TEXT', lockedGroup.id, { name: 'Inside locked', x: 10, y: 10, width: 150, height: 30, text: 'No edit' })

  // Node has no CanvasKit renderer; stub hitTestAtPoint to run the real SceneGraph deep hit test.
  const hitSpy = vi.spyOn(editor, 'hitTestAtPoint').mockImplementation((cx, cy, deep = false) =>
    deep ? graph.hitTestDeep(cx, cy, page.id) : graph.hitTest(cx, cy, page.id),
  )
  const selectSpy = vi.spyOn(editor, 'select')
  const editSpy = vi.spyOn(editor, 'startTextEditing')

  return { editor, graph, page, frame, group, title, subtitle, lockedText, lockedGroup, textInLockedGroup, hitSpy, selectSpy, editSpy }
}

function touchPoint(identifier: number, clientX: number, clientY: number) {
  return { identifier, clientX, clientY } as Touch
}

describe('isPhoneViewport', () => {
  test.each([
    [320, 640, true],
    [899, 900, true],
    [900, 900, false],
    [1280, 900, false],
    [844, 390, true],
    [932, 430, true],
    [900, 499, true],
    [900, 500, false],
  ])('%ix%i -> %s', (width, height, expected) => {
    expect(isPhoneViewport(width, height)).toBe(expected)
  })
})

describe('installEasyInput', () => {
  test('desktop click resolves zoomed, offset nested text and starts editing immediately', () => {
    const { editor, frame, title, hitSpy, selectSpy, editSpy } = createNestedFixture()
    editor.state.zoom = 2
    editor.state.panX = 40
    editor.state.panY = 20
    const { stage, canvas, fire } = createStagePair({ left: 360, top: 112, width: 800, height: 600 })

    // Simulate OpenPencil selecting the outer frame on mousedown before Easy's mouseup runs.
    canvas.addEventListener('mousedown', () => editor.select([frame.id]))
    const stop = installEasyInput(stage, editor, { editText: editor.startTextEditing, isPhone: () => false })

    // Title world coords: x = 20 + 10 = 30..230, y = 20 + 10 = 30..70. Pick canvas (80, 45).
    // Screen relative to canvas: sx = 80 * 2 + 40 = 200, sy = 45 * 2 + 20 = 110.
    // Viewport client coords: clientX = 360 + 200 = 560, clientY = 112 + 110 = 222.
    fire('mousedown', { button: 0, clientX: 560, clientY: 222 })
    expect(editor.state.selectedIds).toEqual(new Set([frame.id]))
    fire('mouseup', { button: 0, clientX: 560, clientY: 222 })

    expect(hitSpy).toHaveBeenCalledWith(80, 45, true)
    expect(selectSpy).toHaveBeenLastCalledWith([title.id])
    expect(editSpy).toHaveBeenCalledTimes(1)
    expect(editSpy).toHaveBeenCalledWith(title.id)
    expect(editor.state.editingTextId).toBe(title.id)
    stop()
  })

  test('phone selects nested text on tap 1 and starts editing on a separated tap 2 during touchend', () => {
    const { editor, frame, title, selectSpy, editSpy } = createNestedFixture()
    const { stage, canvas, fire } = createStagePair({ left: 0, top: 56, width: 390, height: 700 })

    // Engine re-selects outer frame on every touchstart before touchend runs.
    canvas.addEventListener('touchstart', () => editor.select([frame.id]))
    const stop = installEasyInput(stage, editor, { editText: editor.startTextEditing, isPhone: () => true })

    // Tap 1 at canvas (80, 45) -> client (80, 101)
    const t1 = touchPoint(1, 80, 101)
    fire('touchstart', { touches: [t1], changedTouches: [t1] })
    fire('touchend', { touches: [], changedTouches: [t1] })

    expect(editor.state.selectedIds).toEqual(new Set([title.id]))
    expect(editSpy).not.toHaveBeenCalled()

    // Tap 2 well later on the same text: editing starts synchronously inside touchend.
    let editedDuringTouchEnd = false
    editSpy.mockImplementationOnce((id) => {
      editedDuringTouchEnd = true
      editor.state.editingTextId = id
    })
    const t2 = touchPoint(2, 82, 102)
    fire('touchstart', { touches: [t2], changedTouches: [t2] })
    // Engine already clobbered selection to outer frame on touchstart, but Easy remembered title.id.
    expect(editor.state.selectedIds).toEqual(new Set([frame.id]))
    fire('touchend', { touches: [], changedTouches: [t2] })

    expect(selectSpy).toHaveBeenLastCalledWith([title.id])
    expect(editedDuringTouchEnd).toBe(true)
    expect(editor.state.editingTextId).toBe(title.id)
    stop()
  })

  test('phone tap on a different text selects it instead of editing', () => {
    const { editor, title, subtitle, editSpy } = createNestedFixture()
    const { stage, fire } = createStagePair({ left: 0, top: 0, width: 390, height: 700 })
    const stop = installEasyInput(stage, editor, { editText: editor.startTextEditing, isPhone: () => true })

    // Tap 1 selects Title (canvas 80, 45)
    const t1 = touchPoint(1, 80, 45)
    fire('touchstart', { touches: [t1], changedTouches: [t1] })
    fire('touchend', { touches: [], changedTouches: [t1] })
    expect(editor.state.selectedIds).toEqual(new Set([title.id]))
    expect(editSpy).not.toHaveBeenCalled()

    // Tap 2 hits Subtitle (canvas 80, 105) -> selects Subtitle only, does not edit
    const t2 = touchPoint(2, 80, 105)
    fire('touchstart', { touches: [t2], changedTouches: [t2] })
    fire('touchend', { touches: [], changedTouches: [t2] })
    expect(editor.state.selectedIds).toEqual(new Set([subtitle.id]))
    expect(editSpy).not.toHaveBeenCalled()
    stop()
  })

  test('ignores drags, two-finger gestures, cancellations and mouse events during a touch', () => {
    const { editor, selectSpy, editSpy } = createNestedFixture()
    const { stage, fire } = createStagePair({ left: 0, top: 0, width: 800, height: 600 })
    const stop = installEasyInput(stage, editor, { editText: editor.startTextEditing, isPhone: () => false })

    // Mouse drag (including drag out and back to start)
    fire('mousedown', { button: 0, clientX: 80, clientY: 45 })
    fire('mousemove', { clientX: 83, clientY: 45 })
    fire('mousemove', { clientX: 80, clientY: 45 })
    fire('mouseup', { button: 0, clientX: 80, clientY: 45 })

    // Touch drag
    const td1 = touchPoint(1, 80, 45)
    const td2 = touchPoint(1, 88, 45)
    fire('touchstart', { touches: [td1], changedTouches: [td1] })
    fire('touchmove', { touches: [td2], changedTouches: [td2] })
    fire('touchend', { touches: [], changedTouches: [td2] })

    // Two-finger pinch
    const p1 = touchPoint(1, 80, 45)
    const p2 = touchPoint(2, 160, 45)
    fire('touchstart', { touches: [p1], changedTouches: [p1] })
    fire('touchstart', { touches: [p1, p2], changedTouches: [p2] })
    fire('touchend', { touches: [p1], changedTouches: [p2] })
    fire('touchend', { touches: [], changedTouches: [p1] })

    // Touch cancel
    const tc = touchPoint(3, 80, 45)
    fire('touchstart', { touches: [tc], changedTouches: [tc] })
    fire('touchcancel', { touches: [], changedTouches: [tc] })
    fire('touchend', { touches: [], changedTouches: [tc] })

    // Mouse pointercancel
    fire('mousedown', { button: 0, clientX: 80, clientY: 45 })
    fire('pointercancel', {})
    fire('mouseup', { button: 0, clientX: 80, clientY: 45 })

    // Stray mouse events while touch is active are ignored (single path per action)
    const ts = touchPoint(4, 80, 45)
    fire('touchstart', { touches: [ts], changedTouches: [ts] })
    fire('mousedown', { button: 0, clientX: 80, clientY: 45 })
    fire('mouseup', { button: 0, clientX: 80, clientY: 45 })
    fire('touchcancel', { touches: [], changedTouches: [ts] })

    expect(selectSpy).not.toHaveBeenCalled()
    expect(editSpy).not.toHaveBeenCalled()
    stop()
  })

  test('with the Text tool a click, a drawn box or a tap picks the place for new words, and the engine’s own tool never sees the press', () => {
    const { editor, title } = createNestedFixture()
    editor.state.zoom = 2
    const { stage, canvas, fire } = createStagePair({ left: 10, top: 20, width: 800, height: 600 })
    const [addText, editText, press] = [vi.fn(), vi.fn(), vi.fn()]
    canvas.addEventListener('mousedown', press)
    canvas.addEventListener('touchstart', press)
    const stop = installEasyInput(stage, editor, { addText, editText, isPhone: () => false })
    editor.select([title.id])
    editor.state.activeTool = 'TEXT'
    fire('mousedown', { button: 0, clientX: 110, clientY: 120, shiftKey: true })
    fire('mousemove', { button: 0, clientX: 210, clientY: 220 })
    fire('mouseup', { button: 0, clientX: 210, clientY: 220 })
    expect(addText).toHaveBeenLastCalledWith({ x: 50, y: 50 })
    const finger = touchPoint(1, 90, 60)
    expect(fire('touchstart', { touches: [finger], changedTouches: [finger] }).defaultPrevented).toBe(true)
    fire('touchend', { touches: [], changedTouches: [finger] })
    expect(addText).toHaveBeenLastCalledWith({ x: 40, y: 20 })
    fire('touchstart', { touches: [finger], changedTouches: [finger] })
    fire('touchmove', { touches: [touchPoint(1, 90, 160)], changedTouches: [] })
    fire('touchend', { touches: [], changedTouches: [touchPoint(1, 90, 160)] })
    expect(addText).toHaveBeenCalledTimes(2)
    expect(press).not.toHaveBeenCalled()
    expect(editText).not.toHaveBeenCalled()
    const right = fire('mousedown', { button: 2, clientX: 110, clientY: 120 })
    expect(right.cancelBubble).toBe(true)
    fire('mouseup', { button: 2, clientX: 110, clientY: 120 })
    expect(addText).toHaveBeenCalledTimes(2)
    expect(press).not.toHaveBeenCalled()
    // Panning with the middle button and pinching stay the engine's.
    fire('mousedown', { button: 1, clientX: 110, clientY: 120 })
    fire('touchstart', { touches: [finger, touchPoint(2, 200, 200)], changedTouches: [] })
    expect(press).toHaveBeenCalledTimes(2)
    stop()
  })

  test('ignores locked text, text in a locked group, active typing, modifiers and non-select tools', () => {
    const { editor, title, lockedText, textInLockedGroup, hitSpy, selectSpy, editSpy } = createNestedFixture()
    const { stage, fire } = createStagePair({ left: 0, top: 0, width: 800, height: 600 })
    const stop = installEasyInput(stage, editor, { editText: editor.startTextEditing, isPhone: () => false })

    // Locked text returned directly by hitTestAtPoint
    hitSpy.mockReturnValueOnce(lockedText)
    fire('mousedown', { button: 0, clientX: 80, clientY: 145 })
    fire('mouseup', { button: 0, clientX: 80, clientY: 145 })

    // Unlocked text inside a locked group
    hitSpy.mockReturnValueOnce(textInLockedGroup)
    fire('mousedown', { button: 0, clientX: 80, clientY: 205 })
    fire('mouseup', { button: 0, clientX: 80, clientY: 205 })

    // Active typing already in progress
    editor.state.editingTextId = title.id
    fire('mousedown', { button: 0, clientX: 80, clientY: 45 })
    fire('mouseup', { button: 0, clientX: 80, clientY: 45 })
    editor.state.editingTextId = null

    // Modified click and right-click
    fire('mousedown', { button: 0, shiftKey: true, clientX: 80, clientY: 45 })
    fire('mouseup', { button: 0, shiftKey: true, clientX: 80, clientY: 45 })
    fire('mousedown', { button: 2, clientX: 80, clientY: 45 })
    fire('mouseup', { button: 2, clientX: 80, clientY: 45 })

    // Non-SELECT tool (e.g. Text drawing or Hand pan)
    editor.setTool('TEXT')
    fire('mousedown', { button: 0, clientX: 80, clientY: 45 })
    fire('mouseup', { button: 0, clientX: 80, clientY: 45 })

    expect(selectSpy).not.toHaveBeenCalled()
    expect(editSpy).not.toHaveBeenCalled()
    stop()
  })
})

test('a click or tap selects a nested gradient or photo directly without starting text editing', () => {
  const { editor, graph, group, lockedGroup, selectSpy, editSpy, hitSpy } = createNestedFixture()
  const paint = { color: { r: 0, g: 0, b: 0, a: 1 }, visible: true, opacity: 1 }
  const portrait = graph.createNode('ELLIPSE', group.id, { fills: [{ ...paint, type: 'GRADIENT_RADIAL' }] })
  const picture = graph.createNode('RECTANGLE', group.id, { fills: [{ ...paint, type: 'IMAGE', imageHash: 'bake' }] })
  const locked = graph.createNode('RECTANGLE', lockedGroup.id, { fills: picture.fills })
  hitSpy.mockReturnValueOnce(portrait).mockReturnValueOnce(picture).mockReturnValueOnce(locked)
  const { stage, fire } = createStagePair({ left: 10, top: 56, width: 800, height: 600 })
  const stop = installEasyInput(stage, editor, { editText: editor.startTextEditing, isPhone: () => false })
  fire('mousedown', { button: 0, clientX: 90, clientY: 101 })
  fire('mouseup', { button: 0, clientX: 90, clientY: 101 })
  expect(selectSpy).toHaveBeenCalledWith([portrait.id])
  for (const touch of [touchPoint(1, 80, 100), touchPoint(2, 80, 200)]) {
    fire('touchstart', { touches: [touch] })
    fire('touchend', { touches: [], changedTouches: [touch] })
  }
  expect(selectSpy).toHaveBeenCalledTimes(2)
  expect(selectSpy).toHaveBeenLastCalledWith([picture.id])
  expect(editSpy).not.toHaveBeenCalled()
  stop()
})
