import { describe, expect, onTestFinished, test, vi } from 'vitest'
import { effectScope, shallowRef } from 'vue'
import { createDesignEditor, useCanvasInput } from '../engine/index.ts'
import { installEasyInput } from './easy-input.ts'
import { isPhoneViewport } from './viewport.ts'
import { createStagePair } from '../../tests/helpers/stage-pair.ts'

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
  test.each(['mousedown', 'touchstart'])('the Text tool leaves a button’s %s available for native activation', type => {
    const { editor } = createNestedFixture()
    editor.state.activeTool = 'TEXT'
    const stage = new EventTarget()
    const stop = installEasyInput(stage, editor, { editText: editor.startTextEditing })
    const press = () => Object.assign(new Event(type, { cancelable: true }), { button: 0, touches: [touchPoint(1, 80, 45)] })
    expect(stage.dispatchEvent(press())).toBe(false)
    const icon = { closest: (selector: string) => selector === 'button' ? {} : null }
    const onButton = Object.defineProperty(press(), 'target', { value: icon })
    expect(stage.dispatchEvent(onButton)).toBe(true)
    stop()
  })

  test('the Text tool lets presses on stage controls through even during capture', () => {
    const { editor } = createNestedFixture()
    editor.state.activeTool = 'TEXT'
    const canvas = new EventTarget()
    const button = new EventTarget()
    const stage = {
      addEventListener(type: string, listener: EventListener) {
        for (const target of [canvas, button]) target.addEventListener(type, listener)
      },
      removeEventListener(type: string, listener: EventListener) {
        for (const target of [canvas, button]) target.removeEventListener(type, listener)
      },
      dispatchEvent: () => true,
      querySelector: () => canvas as Element,
    }
    const stop = installEasyInput(stage, editor, { editText: vi.fn() })
    for (const type of ['mousedown', 'touchstart']) {
      const press = () => Object.assign(new Event(type, { cancelable: true }), { button: 0, touches: [touchPoint(1, 80, 45)] })
      expect(canvas.dispatchEvent(press())).toBe(false)
      expect(button.dispatchEvent(press())).toBe(true)
    }
    stop()
  })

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

describe('beside the engine’s own canvas input', () => {
  function type(isPhone: boolean, view = 'easy') {
    const fixture = createNestedFixture()
    const { editor } = fixture
    const { stage, canvas, fire } = createStagePair({ left: 0, top: 0, width: 800, height: 600 })
    let now = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.stubGlobal('window', new EventTarget())
    // The engine turns a touch into a mouse event, which carries no count. Node has only the base Event.
    vi.stubGlobal('MouseEvent', class extends Event {
      constructor(type: string, { bubbles, ...init }: MouseEventInit) { super(type, { bubbles }); Object.assign(this, init) }
    })
    const [kit, renderer] = [{}, {
      zoom: 1, fontGeneration: 0, buildParagraph: () => null, redrawNode() {}, invalidateNodePicture() {}, invalidateVectorPath() {},
      tiledScene: { invalidateNode() {}, invalidateStructure() {} },
    }] as unknown as Parameters<typeof editor.setCanvasKit>
    editor.setCanvasKit(kit, renderer)
    // Without CanvasKit no letter has a place: every press lands on the seventh.
    const words = editor.textEditor!
    vi.spyOn(words, 'setCursorAt').mockImplementation(() => words.setCaret(6))
    vi.spyOn(words, 'selectWordAt').mockImplementation(() => words.selectWord(6))
    const scope = effectScope()
    const stop = installEasyInput(stage, editor, {
      enabled: () => view === 'easy', isPhone: () => isPhone,
      editText: id => { editor.startTextEditing(id); words.selectAll() },
    })
    onTestFinished(() => { stop(); scope.stop(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
    const noLabel = () => null
    scope.run(() => useCanvasInput(shallowRef(canvas as unknown as HTMLCanvasElement), editor, noLabel, noLabel, noLabel))
    const press = (clientY: number, detail: number) => { fire('mousedown', { button: 0, detail, clientX: 80, clientY }) }
    const release = (clientY: number, detail: number) => { fire('mouseup', { button: 0, detail, clientX: 80, clientY }) }
    return {
      ...fixture, fire, words, press, release,
      picked: () => words.getSelectedText(),
      click(clientY: number, detail: number) { press(clientY, detail); release(clientY, detail) },
      tap(clientY: number, after: number, { clientX = 80, hold = 80 } = {}) {
        now += after
        const touch = touchPoint(1, clientX, clientY)
        fire('touchstart', { touches: [touch], changedTouches: [touch] })
        now += hold
        fire('touchend', { touches: [], changedTouches: [touch] })
      },
    }
  }

  test('a double or triple click opens a text with all of its words picked, the next text too; in an open text it picks a word', () => {
    const { editor, title, subtitle, picked, click } = type(false)
    click(45, 1)
    expect(editor.state.editingTextId).toBe(title.id)
    for (const detail of [2, 3]) {
      expect(picked()).toBe('Bake sale')
      click(45, detail)
    }
    expect(picked()).toBe('Bake sale')
    click(45, 1)
    expect(picked()).toBe('')
    click(45, 2)
    expect(picked()).toBe('sale')
    click(105, 1)
    expect(editor.state.editingTextId).toBe(subtitle.id)
    expect(picked()).toBe('Saturday 10am')
    click(105, 2)
    expect(picked()).toBe('Saturday 10am')
    click(105, 1)
    expect(picked()).toBe('')
  })

  test('on a phone taps some way apart do the same, and a later one places the cursor', () => {
    const { editor, title, subtitle, picked, tap } = type(true)
    tap(45, 1000)
    expect(editor.state.editingTextId).toBeNull()
    tap(50, 200, { clientX: 92 })
    expect(editor.state.editingTextId).toBe(title.id)
    expect(picked()).toBe('Bake sale')
    tap(105, 1000)
    expect(editor.state.editingTextId).toBe(subtitle.id)
    for (const clientX of [92, 80]) {
      expect(picked()).toBe('Saturday 10am')
      tap(100, 100, { clientX })
    }
    expect(picked()).toBe('Saturday 10am')
    tap(105, 450)
    expect(picked()).toBe('')
  })

  test('the time of a run is counted from press to press, as the engine counts it', () => {
    const { picked, tap } = type(true)
    tap(45, 1000)
    tap(45, 1000, { hold: 200 })
    expect(picked()).toBe('Bake sale')
    tap(45, 400)
    expect(picked()).toBe('')
  })

  test('what is typed before the button comes up stays', () => {
    const { subtitle, words, picked, click, press, release } = type(false)
    click(45, 1)
    press(105, 1)
    expect(picked()).toBe('Saturday 10am')
    words.insert('S', subtitle)
    release(105, 1)
    expect(picked()).toBe('')
    expect(words.state!.text).toBe('S')
  })

  test('a text closed and opened again leaves the next press to the engine', () => {
    const { editor, title, picked, click } = type(false)
    click(45, 1)
    editor.commitTextEdit()
    editor.startTextEditing(title.id)
    click(45, 2)
    expect(picked()).toBe('sale')
  })

  test('a press on a control over the canvas picks nothing, a quick one on another text goes there, and two fingers still zoom', () => {
    const { editor, subtitle, words, picked, tap, fire } = type(false)
    tap(45, 1000)
    tap(105, 200)
    expect(editor.state.editingTextId).toBe(subtitle.id)
    expect(picked()).toBe('Saturday 10am')
    words.setCaret(3)
    fire('mousedown', { button: 0, detail: 1, clientX: 700, clientY: 580 }, true)
    expect(picked()).toBe('')
    const fingers = [touchPoint(1, 80, 105), touchPoint(2, 160, 105)]
    expect(fire('touchstart', { touches: fingers, changedTouches: fingers }).cancelBubble).toBe(false)
  })

  test('the Designer view keeps the engine’s ways', () => {
    const { editor, title, subtitle, picked, click } = type(false, 'designer')
    editor.startTextEditing(title.id)
    click(105, 1)
    expect(editor.state.editingTextId).toBe(subtitle.id)
    expect(picked()).toBe('')
    click(105, 2)
    expect(picked()).toBe('Saturday')
  })
})
