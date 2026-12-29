// What the canvas shows of a design as the room for it changes: all of it, as long as all of it was shown, and on a phone
// the words being typed, above the keyboard.
import type { Editor } from '@open-pencil/core'
import { getAxisAlignedWorldBounds, getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import Matrix from '@open-pencil/scene-graph/matrix'

/** The canvas in px, and what stays clear on each side of a design shown whole. */
export interface Room { width: number; height: number; margin: number }
interface View { panX: number; panY: number; zoom: number }

// The engine leaves this much itself, more on the left and at the top for Figma's rulers.
const RULERS = { left: 45, right: 25, top: 45, bottom: 35 }
// It writes a design's name above it, which a phone's margin would cut in half.
const NAME = 28
// In px on the screen: clear round what is typed, and a line tall enough to read.
const CLEAR = 16
const READABLE = 20

const viewOf = ({ state: { panX, panY, zoom } }: Editor): View => ({ panX, panY, zoom })
// The engine and the page can count the canvas a pixel apart.
const alike = (a: View, b: View) =>
  Math.abs(a.panX - b.panX) < 2 && Math.abs(a.panY - b.panY) < 2 && Math.abs(a.zoom / b.zoom - 1) < 0.01

function takeRoom(editor: Editor, { width, height, margin }: Room) {
  if (width && height) editor.setViewportSize(width, height)
  editor.setViewportChrome({ left: margin - RULERS.left, right: margin - RULERS.right, top: Math.max(margin, NAME) - RULERS.top, bottom: margin - RULERS.bottom })
}

/** Moves the view no further than it takes to have the text in sight, its caret too, or that alone where all is too much. */
function showTyping(editor: Editor, { width, height }: Room) {
  const { graph, state } = editor
  const text = graph.getNode(state.editingTextId ?? '')
  if (!text) return
  const whole = getAxisAlignedWorldBounds(text, graph)
  const caret = text.textPathData ? null : editor.textEditor?.getCaretRect()
  let line = whole
  let tall = text.fontSize
  if (caret) {
    const toPage = getWorldMatrix(text, graph)
    const [a, b] = [caret.y0, caret.y1].map(y => Matrix.mapPoint(toPage, { x: caret.x, y })) as [typeof whole, typeof whole]
    line = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) }
    tall = Math.hypot(line.width, line.height) || tall
  }
  const readable = Math.min(READABLE / tall, (width - 2 * CLEAR) / whole.width)
  if (readable > state.zoom) editor.setZoomAroundPoint(readable, 0, 0)
  const { panX, panY, zoom } = state
  const along = (at: 'x' | 'y', side: 'width' | 'height', pan: number, space: number) => {
    // Lines typed in a box of a fixed height go on below it.
    let [from, to] = [Math.min(whole[at], line[at]), Math.max(whole[at] + whole[side], line[at] + line[side])]
    if ((to - from) * zoom > space - 2 * CLEAR) [from, to] = [line[at], line[at] + line[side]]
    const start = from * zoom + pan
    return Math.max(CLEAR - start, Math.min(0, space - CLEAR - start - (to - from) * zoom))
  }
  editor.pan(along('x', 'width', panX, width), along('y', 'height', panY, height))
}

export function createCanvasView(editor: Editor, room: Room) {
  let typing: { before: View; after: View } | null = null
  /** The view as the person left it: what typing moved doesn't count, unless they have moved it since. */
  const chosen = () => typing && alike(viewOf(editor), typing.after) ? typing.before : viewOf(editor)
  takeRoom(editor, room)
  return {
    /** The canvas has another size. A design shown whole is shown whole again; a view the person chose stays. */
    resize(next: Room) {
      if (!typing && next.width === room.width && next.height === room.height && next.margin === room.margin) return
      const shown = chosen()
      typing = null
      const whole = [room, { ...room, ...editor.getViewportSize() }].some(old => {
        takeRoom(editor, old)
        editor.zoomToFit()
        return alike(shown, viewOf(editor))
      })
      room = next
      takeRoom(editor, room)
      if (whole) return editor.zoomToFit()
      Object.assign(editor.state, shown)
      editor.requestRepaint()
    },
    /** This is what a phone's keyboard leaves of the canvas while text is typed on it. */
    type(left: Room) {
      const before = chosen()
      takeRoom(editor, left)
      showTyping(editor, left)
      typing = { before, after: viewOf(editor) }
    },
  }
}
