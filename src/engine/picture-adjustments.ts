import type { Editor, EditorUndoStep } from '@open-pencil/core'
import { createCanvasKitRasterCodec } from '@open-pencil/core/io/formats/raster'
import type { SceneNode } from '@open-pencil/scene-graph'
import { imageHeader } from '@open-pencil/scene-graph/images'
import { type easySelection, isLocked, picturePaint } from './easy.ts'

export const limit = 100
export const inRange = (value: number) => value >= -limit && value <= limit

export const adjustments = [
  { name: 'Brightness', field: 'exposure' },
  { name: 'Contrast', field: 'contrast' },
  { name: 'Saturation', field: 'saturation' },
] as const
export type Field = typeof adjustments[number]['field']
type Readiness = { canvasReady: boolean }
export type PictureTarget = NonNullable<ReturnType<typeof pictureTarget>>

export function adjustmentValue({ paint }: PictureTarget, field: Field) {
  return Number(((paint.filters?.[field] ?? 0) * limit).toFixed(5))
}

// A damaged picture can still have a valid header. Keep only the verdict across previews.
const readable = new WeakMap<Uint8Array, boolean>()
function canRead(editor: Editor, bytes: Uint8Array) {
  const kit = editor.renderer?.ck
  if (!kit) return !!imageHeader(bytes)
  if (!readable.has(bytes)) {
    try { readable.set(bytes, !!createCanvasKitRasterCodec(kit).decode(bytes)) }
    catch {
      console.error('design.easy.picture_decode_failed')
      readable.set(bytes, false)
    }
  }
  return readable.get(bytes)
}

const hidden = (layer: SceneNode) => layer.isMask || !layer.visible || !layer.opacity

export function pictureTarget(editor: Editor, { canvasReady }: Readiness, selection?: ReturnType<typeof easySelection>) {
  const { graph, state } = editor
  if (state.selectedIds.size !== 1) return
  // getSelectedNode returns a copy. Only the graph can tell two layers with the same id apart.
  const node = graph.getNode(state.selectedIds.values().next().value!)
  if (!node || node.type === 'TEXT' || node.type === 'GROUP' || node.type === 'CANVAS') return
  // The selection bar already checked the lock and found the visible paint. Opening and writing check afresh.
  const paint = selection ? selection.picture : picturePaint(graph, node)
  if (paint?.type !== 'IMAGE') return
  const page = state.currentPageId
  const boundary = graph.closest(node.id, layer => layer.type === 'CANVAS' || hidden(layer))
  if (boundary?.id !== page || hidden(boundary)) return
  const hash = paint.imageHash
  const bytes = hash && graph.images.get(hash)
  const unreadable = !bytes || !canRead(editor, bytes)
  const reason = !selection && isLocked(editor, node.id) ? 'Unlock the layer first.'
    : !canvasReady || state.hostRestrictions.readOnly ? 'Waiting for the canvas.'
    : unreadable ? 'Can’t read this picture. Choose Replace picture.' : undefined
  return { graph, page, node, index: node.fills.indexOf(paint), paint, hash, reason, unreadable }
}

export function adjustmentFailure() {
  console.error('design.easy.adjust_picture_failed')
  return 'Couldn’t adjust this picture. Try again.'
}

export function samePicture(a: PictureTarget, b: PictureTarget | undefined) {
  return b && a.graph === b.graph && a.page === b.page && a.node === b.node && a.hash === b.hash && a.index === b.index
}

export type DragStart = { value: number; stacks: Editor['undo']['stacks']; step?: EditorUndoStep }
type Edit = Readiness & ({ field: Field; value: number; coalesceKey?: string; start?: DragStart } | { field?: never })

export function adjustPicture(editor: Editor, target: PictureTarget, edit: Edit) {
  const current = pictureTarget(editor, edit)
  if (!current || current.reason || !samePicture(target, current) || target.paint !== current.paint) return
  const { node, paint, index } = current
  const filters = { ...paint.filters }
  let start: DragStart | undefined
  let label = 'Reset picture adjustments'
  if (edit.field) {
    const { field, value } = edit
    // The archive stores floats. Typing back the displayed value should keep the original fraction.
    if (!inRange(value) || adjustmentValue(current, field) === value || Math.fround(filters[field] ?? 0) === Math.fround(value / limit)) return
    filters[field] = value / limit
    label = adjustments.find(row => row.field === field)!.name + ' ' + value
    const { undo } = editor
    if (edit.coalesceKey && !undo.isRecording) {
      if (edit.start?.step?.coalesceKey === edit.coalesceKey && edit.start.step === undo.peekUndo()) {
        start = edit.start
        // Restore the exact paint (including absent filters) and any Redo steps displaced by the preview.
        if (start.value === value) {
          undo.undo()
          undo.load(start.stacks)
          return { label, target: { ...current, paint: node.fills[index]! } }
        }
      } else {
        const { undo: previous, redo } = undo.stacks
        start = { value: adjustmentValue(current, field), stacks: { undo: previous.slice(), redo } }
      }
    }
  } else {
    if (!adjustments.some(({ field }) => filters[field])) return
    for (const { field } of adjustments) filters[field] = 0
  }
  const fills = node.fills.with(index, { ...paint, filters })
  const coalesceKey = edit.field ? edit.coalesceKey : undefined
  editor.recordEdit({ label, selection: 'keep', coalesceKey }, () => editor.updateNode(node.id, { fills }))
  if (start) start.step = editor.undo.peekUndo()
  return { label, start, target: { ...current, paint: fills[index]! } }
}
