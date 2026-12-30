// Rule: a design shown whole stays whole and in the middle as the canvas changes size, a view the person chose stays, and what is typed on a phone is in sight above the keyboard.
import { readFileSync } from 'node:fs'
import { createEditor, type Editor } from '@open-pencil/core'
import { getAxisAlignedWorldBounds } from '@open-pencil/scene-graph/coordinate'
import { expect, test, vi } from 'vitest'
import { enableTyping } from '../../tests/helpers/enable-typing.ts'
import { createCanvasView } from './canvas-view.ts'

const phone = { width: 390, height: 560, margin: 16 }
const overKeyboard = { width: 390, height: 240, margin: 16 }

/** A flyer on a canvas of this size, shown whole, with an editor that takes text. */
function flyer(room = phone) {
  const editor = createEditor()
  enableTyping(editor)
  const frame = editor.graph.createNode('FRAME', editor.state.currentPageId, { width: 816, height: 1056 })
  const view = createCanvasView(editor, room)
  editor.zoomToFit()
  return { editor, frame, view }
}

/** Where a layer, or a point in it, is on the canvas. */
function placeOf(editor: Editor, id: string) {
  const { x, y, width, height } = getAxisAlignedWorldBounds(editor.graph.getNode(id)!, editor.graph)
  const { panX, panY, zoom } = editor.state
  const [left, top] = [x * zoom + panX, y * zoom + panY]
  return { left, top, right: left + width * zoom, bottom: top + height * zoom }
}
const viewOf = ({ state: { panX, panY, zoom } }: Editor) => ({ panX, panY, zoom })

function typeIn(editor: Editor, parent: string, layer: object, caret: { x: number; y0: number; y1: number }) {
  const text = editor.graph.createNode('TEXT', parent, { text: 'Free entry', fontSize: 24, width: 200, height: 30, ...layer })
  editor.startTextEditing(text.id)
  vi.spyOn(editor.textEditor!, 'getCaretRect').mockReturnValue(caret)
  return text
}

test('on a wide screen a design shown whole has the same margin on every side', () => {
  const room = { width: 1280, height: 780, margin: 45 }
  const { editor, frame } = flyer(room)
  const { left, top, right, bottom } = placeOf(editor, frame.id)
  expect(left).toBeCloseTo(room.width - right)
  expect(top).toBeCloseTo(45)
  expect(room.height - bottom).toBeCloseTo(45)
})

test('on a phone a design shown whole leaves room at the top for its name', () => {
  const room = { ...phone, height: 420 }
  const { editor, frame } = flyer(room)
  const { left, top, right, bottom } = placeOf(editor, frame.id)
  expect(top).toBeCloseTo(28)
  expect(room.height - bottom).toBeCloseTo(16)
  expect(left).toBeCloseTo(room.width - right)
  expect(left).toBeGreaterThanOrEqual(16)
})

test("the phone app's check in the simulators reckons the same size for a design shown whole", () => {
  const [, sides, ends] = readFileSync('phone.check.js', 'utf8').match(/clientWidth - (\d+)\) \/ 816, \(stage\.clientHeight - (\d+)\) \/ 1056/)!
  const margin = Number(readFileSync('src/editor/EditorCanvas.vue', 'utf8').match(/margin: isPhoneViewport\(\) \? (\d+)/)![1])
  for (const room of [{ ...phone, margin }, { ...phone, margin, height: 420 }]) {
    const fit = Math.min((room.width - Number(sides)) / 816, (room.height - Number(ends)) / 1056)
    expect(flyer(room).editor.state.zoom).toBeCloseTo(fit, 4)
  }
})

test('a design shown whole stays whole as a panel opens and closes, with a strip that came between', () => {
  const { editor, frame, view } = flyer()
  const before = viewOf(editor)
  view.resize({ ...phone, height: 380 })
  const { top, bottom } = placeOf(editor, frame.id)
  expect(top).toBeCloseTo(28)
  expect(bottom).toBeCloseTo(364)
  view.resize(phone)
  expect(viewOf(editor)).toEqual(before)

  // The strip took its height without a word to the view, and the engine measured the canvas itself.
  editor.setViewportSize(390, 500)
  view.resize({ ...phone, height: 320 })
  expect(placeOf(editor, frame.id).bottom).toBeCloseTo(304)
  editor.setViewportSize(390, 500)
  editor.zoomToFit()
  view.resize({ ...phone, height: 300 })
  expect(placeOf(editor, frame.id).bottom).toBeCloseTo(284)
})

test('a view the person chose stays as the canvas changes size', () => {
  const { editor, view } = flyer()
  editor.setZoomAroundPoint(1, 100, 100)
  const chosen = viewOf(editor)
  view.resize({ ...phone, height: 380 })
  expect(viewOf(editor)).toEqual(chosen)
  view.resize({ width: 1280, height: 780, margin: 45 })
  expect(viewOf(editor)).toEqual(chosen)
})

test('text at the foot of a design comes above the keyboard, big enough to read, and the design is whole again after', () => {
  const { editor, frame, view } = flyer()
  const before = viewOf(editor)
  const text = typeIn(editor, frame.id, { x: 40, y: 1000 }, { x: 200, y0: 0, y1: 30 })
  expect(placeOf(editor, text.id).bottom).toBeGreaterThan(overKeyboard.height)
  view.type(overKeyboard)
  const { left, top, right, bottom } = placeOf(editor, text.id)
  expect(Math.min(left, top)).toBeGreaterThanOrEqual(16)
  expect(right).toBeLessThanOrEqual(390 - 16)
  expect(bottom).toBeCloseTo(240 - 16)
  expect(bottom - top).toBeCloseTo(20)

  // Typing on moves nothing that is in sight already.
  const typing = viewOf(editor)
  view.type(overKeyboard)
  expect(viewOf(editor)).toEqual({ panX: expect.closeTo(typing.panX), panY: expect.closeTo(typing.panY), zoom: expect.closeTo(typing.zoom) })

  editor.commitTextEdit()
  view.resize(phone)
  expect(viewOf(editor).zoom).toBeCloseTo(before.zoom)
  expect(viewOf(editor).panY).toBeCloseTo(before.panY)
})

test('where the text is more than the canvas shows, its caret is in sight', () => {
  const { editor, frame, view } = flyer()
  const caret = { x: 700, y0: 900, y1: 930 }
  typeIn(editor, frame.id, { x: 40, y: 40, width: 736, height: 980 }, caret)
  view.type(overKeyboard)
  const { zoom, panY } = editor.state
  expect((40 + caret.y1) * zoom + panY).toBeCloseTo(240 - 16)
  // The lines are as wide as the canvas, so they get no bigger than that.
  expect(zoom).toBeCloseTo((390 - 32) / 736)

  // At the zoom the person chose, a line can be wider than the canvas too.
  editor.setZoomAroundPoint(2, 0, 0)
  view.type(overKeyboard)
  const { panX, panY: down } = editor.state
  expect((40 + caret.x) * 2 + panX).toBeCloseTo(390 - 16)
  expect((40 + caret.y1) * 2 + down).toBeCloseTo(240 - 16)
})

test('turned text is in sight as it is typed', () => {
  const { editor, frame, view } = flyer()
  const text = typeIn(editor, frame.id, { x: 600, y: 900, rotation: 90 }, { x: 200, y0: 0, y1: 30 })
  view.type(overKeyboard)
  const { left, top, right, bottom } = placeOf(editor, text.id)
  expect(Math.min(left, top)).toBeGreaterThanOrEqual(16 - 1e-6)
  expect(right).toBeLessThanOrEqual(390 - 16 + 1e-6)
  expect(bottom).toBeLessThanOrEqual(240 - 16 + 1e-6)
})

test.each([
  ['', false],
  [', also after more is typed', true],
])('a view moved while typing stays when the keyboard goes%s', (_, typedOn) => {
  const { editor, frame, view } = flyer()
  typeIn(editor, frame.id, { x: 40, y: 1000 }, { x: 200, y0: 0, y1: 30 })
  view.type(overKeyboard)
  editor.pan(-30, 60)
  const moved = viewOf(editor)
  if (typedOn) {
    view.type(overKeyboard)
    expect(viewOf(editor)).not.toEqual(moved) // back above the keyboard
  }
  view.resize(phone)
  expect(viewOf(editor)).toEqual(moved)
})

test('a line typed below a box of a fixed height is in sight', () => {
  const { editor, frame, view } = flyer()
  const caret = { x: 60, y0: 60, y1: 90 }
  const text = typeIn(editor, frame.id, { x: 40, y: 900 }, caret)
  view.type(overKeyboard)
  const { zoom, panY } = editor.state
  expect((900 + caret.y1) * zoom + panY).toBeCloseTo(240 - 16)
  expect(placeOf(editor, text.id).top).toBeGreaterThanOrEqual(16)
})
