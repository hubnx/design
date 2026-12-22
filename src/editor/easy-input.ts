import type { Editor } from '../engine/index.ts'
import { isLocked, picturePaint } from '../engine/easy.ts'
import { isPhoneViewport } from './viewport.ts'

// OpenPencil's private isPastPointerDragThreshold starts a drag at 3 screen pixels.
const DRAG_THRESHOLD = 3

type Pending =
  | { kind: 'mouse'; x: number; y: number; prior: string | null }
  | { kind: 'touch'; id: number; x: number; y: number; prior: string | null }

export interface EasyInputOptions {
  editText: (id: string) => void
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

const canInspect = (editor: Editor, enabled: () => boolean) => {
  const { activeTool, editingTextId, nodeEditState, penState, pencilState } = editor.state
  return enabled() && activeTool === 'SELECT' && !editingTextId && !nodeEditState && !penState && !pencilState
}

const findTouch = (list: ArrayLike<Touch>, id: number) => Array.from(list).find((t) => t.identifier === id)

/**
 * Handles completed, unmodified Easy selection clicks and taps on the canvas stage.
 * Captures prior selection before the engine's canvas listeners act, then completes after them
 * so nested text is selected directly (and edited on desktop click or second phone tap).
 */
export function installEasyInput(
  stage: EventTarget & { querySelector?: (selector: string) => Element | null; getBoundingClientRect?: () => DOMRect },
  editor: Editor,
  options: EasyInputOptions,
): () => void {
  const enabled = options.enabled ?? (() => true)
  const isPhone = options.isPhone ?? (() => isPhoneViewport())
  const getCanvas = options.getCanvas ?? (() => stage.querySelector?.('canvas') ?? (stage.getBoundingClientRect ? stage as Element : null))
  let pending: Pending | null = null
  const cancel = () => { pending = null }

  function complete(clientX: number, clientY: number, prior: string | null) {
    if (!canInspect(editor, enabled)) return
    const canvas = getCanvas()
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const { x, y } = editor.screenToCanvas(clientX - rect.left, clientY - rect.top)
    const hit = editor.hitTestAtPoint(x, y, true)
    if (!hit || (hit.type !== 'TEXT' && !picturePaint(editor.graph, hit))) return
    if (isLocked(editor, hit.id)) return
    editor.select([hit.id])
    if (hit.type === 'TEXT' && (!isPhone() || prior === hit.id)) options.editText(hit.id)
  }

  const onMouseDown = (event: Event) => {
    const e = event as MouseEvent
    if (pending?.kind === 'touch') return
    if (e.button !== 0 || modified(e) || !canInspect(editor, enabled)) { pending = null; return }
    pending = { kind: 'mouse', x: e.clientX, y: e.clientY, prior: soleSelectedId(editor) }
  }
  const onMouseMove = (event: Event) => {
    const e = event as MouseEvent
    if (pending?.kind === 'mouse' && isDrag(pending.x, pending.y, e.clientX, e.clientY)) pending = null
  }
  const onMouseUp = (event: Event) => {
    if (pending?.kind !== 'mouse') return
    const g = pending; pending = null
    const e = event as MouseEvent
    if (e.button === 0 && !modified(e) && !isDrag(g.x, g.y, e.clientX, e.clientY)) complete(e.clientX, e.clientY, g.prior)
  }
  const onTouchStart = (event: Event) => {
    const e = event as TouchEvent
    if (e.touches.length !== 1 || modified(e) || !canInspect(editor, enabled)) { pending = null; return }
    const t = e.touches[0]!
    pending = { kind: 'touch', id: t.identifier, x: t.clientX, y: t.clientY, prior: soleSelectedId(editor) }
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
    if (t && !isDrag(g.x, g.y, t.clientX, t.clientY)) complete(t.clientX, t.clientY, g.prior)
  }

  // Capture on start so prior selection is read before the engine mutates it; bubble on end to run after.
  const bindings: Array<[EventTarget, string, EventListener, boolean]> = [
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
