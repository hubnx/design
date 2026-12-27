import type { Editor } from '@open-pencil/core'
import { colorToFill, colorToHex } from '@open-pencil/scene-graph/color'
import { isGradientFill } from '@open-pencil/scene-graph/gradient'
import { isLocked } from './easy.ts'

export type PageColour =
  | { kind: 'solid'; hex: string; locked: boolean }
  | { kind: 'none'; locked: boolean }
  | { kind: 'other'; what: 'gradient' | 'picture' | 'several fills' }

function background(editor: Editor): { id: string; colour: PageColour; opacity?: number } | null {
  const layers = editor.graph.getNode(editor.state.currentPageId)?.childIds
  if (layers?.length !== 1) return null
  const frame = editor.graph.getNode(layers[0]!)
  if (frame?.type !== 'FRAME') return null

  const { id } = frame
  const fills = frame.fills.filter(fill => fill.visible)
  if (fills.length > 1) return { id, colour: { kind: 'other', what: 'several fills' } }
  const [fill] = fills
  if (!fill) return { id, colour: { kind: 'none', locked: isLocked(editor, id) } }
  if (fill.type === 'SOLID') {
    const hex = colorToHex(fill.color).toLowerCase()
    return { id, colour: { kind: 'solid', hex, locked: isLocked(editor, id) }, opacity: fill.opacity }
  }
  if (isGradientFill(fill.type)) return { id, colour: { kind: 'other', what: 'gradient' } }
  if (fill.type === 'IMAGE') return { id, colour: { kind: 'other', what: 'picture' } }
  return null
}

export function pageColour(editor: Editor): PageColour | null {
  return background(editor)?.colour ?? null
}

export function setPageColour(editor: Editor, hex: string) {
  const current = background(editor)
  if (!current || current.colour.kind === 'other' || current.colour.locked) {
    throw new Error('Background colour is not editable')
  }
  const fills = [{ ...colorToFill(hex), opacity: current.opacity ?? 1 }]
  editor.updateNodeWithUndo(current.id, { fills }, `Background ${hex}`)
}
