import type { Editor } from '../engine/index.ts'
import { hitsLockedSelection, isLocked, picturePaint, unlockedSelection } from '../engine/easy.ts'
import { isPhoneViewport } from './viewport.ts'

// OpenPencil's private isPastPointerDragThreshold starts a drag at 3 screen pixels.
const DRAG_THRESHOLD = 3
// Nor does it export how long its click counter waits for the next press of a run. A touch carries no count of its own.
const RUN_DELAY = 500

type Pending = { x: number; y: number; prior: string | null; adds: boolean } & ({ kind: 'mouse' } | { kind: 'touch'; id: number })

export interface EasyInputOptions {
  editText: (id: string) => void
  commitHiddenDrafts?: () => boolean
  /** Adds words at a point of the page: on top of the design, where the engine's Text tool would move its layers to make room. */
  addText?: (point: { x: number; y: number }) => void
  /** Enables Easy text and picture gestures. Selection locks apply in both views. */
  enabled?: () => boolean
  isPhone?: () => boolean
  getCanvas?: () => Pick<Element, 'getBoundingClientRect'> | null
}

const modified = (e: { shiftKey?: boolean; altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }) =>
  Boolean(e.shiftKey || e.altKey || e.ctrlKey || e.metaKey)

const isDrag = (x0: number, y0: number, x1: number, y1: number) =>
  Math.hypot(x1 - x0, y1 - y0) >= DRAG_THRESHOLD

const soleSelectedId = (editor: Editor) =>
  editor.state.selectedIds.size === 1 ? [...editor.state.selectedIds][0] ?? null : null

const canTransform = (editor: Editor) => {
  const { activeTool, editingTextId, nodeEditState, penState, pencilState } = editor.state
  return (activeTool === 'SELECT' || activeTool === 'SCALE') && !editingTextId && !nodeEditState && !penState && !pencilState
}

const findTouch = (list: ArrayLike<Touch>, id: number) => Array.from(list).find((t) => t.identifier === id)

/**
 * Handles completed, unmodified Easy selection clicks and taps on the canvas stage.
 * Captures prior selection before the engine's canvas listeners act, then completes after them
 * so nested text is selected directly (and edited on desktop click or second phone tap).
 * A press that opens a text leaves all of its words picked, as they are there to be replaced.
 */
export function installEasyInput(
  stage: EventTarget & { querySelector?: (selector: string) => Element | null; getBoundingClientRect?: () => DOMRect },
  editor: Editor,
  options: EasyInputOptions,
): () => void {
  const enabled = options.enabled ?? (() => true)
  const isPhone = options.isPhone ?? (() => isPhoneViewport())
  const getCanvas = options.getCanvas ?? (() => stage.querySelector?.('canvas') ?? (stage.getBoundingClientRect ? stage as Element : null))
  // Capture runs before a control can stop the event. Let it keep focus and the tap that generates its click.
  const onControl = ({ target }: Event) => target && target !== stage && target !== getCanvas()
  let pending: Pending | null = null
  // The typing that a press began, with all of its words picked.
  let opened: object | null = null
  let pressedAt = 0
  let editedBefore: string | null | undefined
  const cancel = () => { pending = null }
  const picksPlace = () => enabled() && editor.state.activeTool === 'TEXT'
  const canInspect = () => enabled() && editor.state.activeTool === 'SELECT' && canTransform(editor)
  function take(event: Event) {
    event.stopPropagation()
    event.preventDefault()
  }

  function canvasPoint(clientX: number, clientY: number) {
    const canvas = getCanvas()
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    return editor.screenToCanvas(clientX - rect.left, clientY - rect.top)
  }

  function complete(clientX: number, clientY: number, { prior, adds }: Pending) {
    if (!(adds ? picksPlace() : canInspect())) return
    const point = canvasPoint(clientX, clientY)
    if (!point) return
    if (adds) return options.addText?.(point)
    const hit = editor.hitTestAtPoint(point.x, point.y, true)
    if (!hit || (hit.type !== 'TEXT' && !picturePaint(editor.graph, hit))) return
    if (isLocked(editor, hit.id)) return
    editor.select([hit.id])
    if (hit.type !== 'TEXT' || isPhone() && prior !== hit.id) return
    options.editText(hit.id)
    opened = editor.textEditor?.state ?? null
  }

  /** Whether this press belongs to the run that opened the text. The engine would pick the word under it, and what is typed would land among the old words. */
  function repeatsOpening(event: MouseEvent | TouchEvent) {
    const now = performance.now()
    const inRun = event.detail ? event.detail > 1 : now - pressedAt < RUN_DELAY
    pressedAt = now
    const press = 'touches' in event ? event.touches[0]! : event
    const point = inRun && opened && opened === editor.textEditor?.state && enabled() ? canvasPoint(press.clientX, press.clientY) : undefined
    if (point && editor.hitTestAtPoint(point.x, point.y, true)?.id === editor.state.editingTextId) return true
    opened = null
    return false
  }

  /** After the engine: while one text is edited, a press on the next opens it with the cursor where the press fell. */
  function pickOpened() {
    const id = editor.state.editingTextId
    if (editedBefore === undefined || !id || id === editedBefore || !enabled()) return
    if (editedBefore) {
      editor.textEditor?.selectAll()
      editor.textSelectionChanged()
    }
    opened = editor.textEditor?.state ?? null
  }

  function guardSelection(event: MouseEvent | TouchEvent) {
    // Scale restores its press-time snapshot before applying the factor, even after an autosave.
    if (editor.state.activeTool === 'SCALE' && options.commitHiddenDrafts?.() === false) {
      take(event)
      return true
    }
    if (!canTransform(editor)) return false
    const free = unlockedSelection(editor)
    if (free.length === editor.state.selectedIds.size) return false
    // Dropping locked layers first would move the handles and send the drag to the layer underneath.
    const press = 'touches' in event ? event.touches[0]! : event
    const point = canvasPoint(press.clientX, press.clientY)
    if (point && hitsLockedSelection(editor, point)) {
      take(event)
      return true
    }
    editor.select(free)
    return false
  }

  // Capture runs before overlay buttons. Cancelling touchstart here would suppress their click.
  const onButton = (event: Event) => (event.target as Element | null)?.closest?.('button')
  const onMouseDown = (event: Event) => {
    editedBefore = undefined
    if (onControl(event)) return
    const e = event as MouseEvent
    if (pending?.kind === 'mouse') pending = null
    if (repeatsOpening(e)) return take(e)
    editedBefore = editor.state.editingTextId
    // The middle button pans. Every other button can start a transform.
    if (onButton(e) || e.button === 1 || guardSelection(e) || pending) return
    const adds = picksPlace()
    if (adds) take(e)
    if (e.button !== 0 || !adds && (!canInspect() || modified(e))) return
    pending = { kind: 'mouse', x: e.clientX, y: e.clientY, prior: soleSelectedId(editor), adds }
  }
  const onMouseMove = (event: Event) => {
    const e = event as MouseEvent
    if (pending?.kind === 'mouse' && !pending.adds && isDrag(pending.x, pending.y, e.clientX, e.clientY)) pending = null
  }
  const onMouseUp = (event: Event) => {
    if (pending?.kind !== 'mouse') return
    const g = pending; pending = null
    const e = event as MouseEvent
    // A box drawn with the Text tool puts its words where it began.
    if (e.button === 0 && g.adds) complete(g.x, g.y, g)
    else if (e.button === 0 && !modified(e) && !isDrag(g.x, g.y, e.clientX, e.clientY)) complete(e.clientX, e.clientY, g)
  }
  const onTouchStart = (event: Event) => {
    editedBefore = undefined
    if (onControl(event)) return
    const e = event as TouchEvent
    pending = null
    if (e.touches.length === 1 && repeatsOpening(e)) return take(e)
    editedBefore = editor.state.editingTextId
    if (onButton(e) || e.touches.length !== 1 || guardSelection(e)) return
    const t = e.touches[0]!
    const adds = picksPlace()
    if (adds) take(e)
    else if (!canInspect() || modified(e)) return
    pending = { kind: 'touch', id: t.identifier, x: t.clientX, y: t.clientY, prior: soleSelectedId(editor), adds }
  }
  const onTouchMove = (event: Event) => {
    if (pending?.kind !== 'touch') return
    const e = event as TouchEvent
    const t = e.touches.length === 1 ? findTouch(e.touches, pending.id) : undefined
    if (!t || isDrag(pending.x, pending.y, t.clientX, t.clientY)) pending = null
  }
  const onTouchEnd = (event: Event) => {
    if (pending?.kind !== 'touch') return
    const g = pending; pending = null
    const e = event as TouchEvent
    if (e.touches.length !== 0 || modified(e)) return
    const t = findTouch(e.changedTouches, g.id)
    if (t && !isDrag(g.x, g.y, t.clientX, t.clientY)) complete(t.clientX, t.clientY, g)
  }

  // Capture on start so prior selection is read before the engine mutates it; bubble on end to run after.
  const bindings: Array<[EventTarget, string, EventListener, boolean]> = [
    [stage, 'mousedown', pickOpened, false], [stage, 'touchstart', pickOpened, false],
    [stage, 'mousedown', onMouseDown, true], [stage, 'mousemove', onMouseMove, false], [stage, 'mouseup', onMouseUp, false],
    [stage, 'touchstart', onTouchStart, true], [stage, 'touchmove', onTouchMove, false], [stage, 'touchend', onTouchEnd, false],
    [stage, 'touchcancel', cancel, false], [stage, 'pointercancel', cancel, false], [stage, 'contextmenu', cancel, false],
  ]
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') bindings.push([window, 'blur', cancel, false])
  for (const [target, type, fn, capture] of bindings) target.addEventListener(type, fn, { capture })
  return () => {
    pending = null
    for (const [target, type, fn, capture] of bindings) target.removeEventListener(type, fn, { capture })
  }
}
