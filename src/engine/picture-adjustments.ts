import type { Editor } from '@open-pencil/core'
import { imageHeader } from '@open-pencil/scene-graph/images'
import { isLocked, picturePaint } from './easy.ts'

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

export function pictureTarget(editor: Editor, { canvasReady }: Readiness) {
  const { graph, state } = editor
  if (state.selectedIds.size !== 1) return
  // getSelectedNode returns a copy. Only the graph can tell two layers with the same id apart.
  const node = graph.getNode(state.selectedIds.values().next().value!)
  if (!node || node.type === 'TEXT' || node.type === 'GROUP' || node.type === 'CANVAS') return
  const paint = picturePaint(graph, node)
  if (paint?.type !== 'IMAGE') return
  const page = state.currentPageId
  if (graph.pageOf(node.id) !== page || graph.closest(node.id, layer => layer.isMask || !layer.visible || !layer.opacity)) return
  const hash = paint.imageHash
  const bytes = hash && graph.images.get(hash)
  const unreadable = !bytes || !imageHeader(bytes)
  const reason = isLocked(editor, node.id) ? 'Unlock the layer first.'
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

type Edit = Readiness & ({ field: Field; value: number; coalesceKey?: string } | { field?: never })

export function adjustPicture(editor: Editor, target: PictureTarget, edit: Edit) {
  const current = pictureTarget(editor, edit)
  if (!current || current.reason || !samePicture(target, current) || target.paint !== current.paint) return
  const { node, paint, index } = current
  const filters = { ...paint.filters }
  let label = 'Reset picture adjustments'
  if (edit.field) {
    const { field, value } = edit
    // The archive stores floats. Typing back the displayed value should keep the original fraction.
    if (!inRange(value) || Math.fround(filters[field] ?? 0) === Math.fround(value / limit)) return
    filters[field] = value / limit
    label = adjustments.find(row => row.field === field)!.name + ' ' + value
  } else {
    if (!adjustments.some(({ field }) => filters[field])) return
    for (const { field } of adjustments) filters[field] = 0
  }
  const fills = node.fills.with(index, { ...paint, filters })
  const coalesceKey = edit.field ? edit.coalesceKey : undefined
  editor.recordEdit({ label, selection: 'keep', coalesceKey }, () => editor.updateNode(node.id, { fills }))
  return { label, target: { ...current, paint: fills[index]! } }
}
