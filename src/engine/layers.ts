import type { Editor } from '@open-pencil/core'
import type { SceneNode } from '@open-pencil/scene-graph'
import { layersOf } from './easy.ts'

export type LayerRow = {
  id: string
  name: string
  kind: 'Text' | 'Frame' | 'Group' | 'Picture' | 'Shape'
  depth: number
  visible: boolean
  locked: boolean
  lockedByAncestor: boolean
  selected: boolean
}

function kind(node: SceneNode): LayerRow['kind'] {
  if (node.type === 'TEXT') return 'Text'
  if (node.type === 'FRAME') return 'Frame'
  if (node.type === 'GROUP') return 'Group'
  return node.fills.some(fill => fill.visible && fill.type === 'IMAGE') ? 'Picture' : 'Shape'
}

export function listLayers(editor: Editor): LayerRow[] {
  const { graph, state: { currentPageId, selectedIds } } = editor
  const rows: LayerRow[] = []

  function visit(parentId: string, depth: number, lockedByAncestor: boolean) {
    const children = layersOf(editor, parentId)
    for (let index = children.length - 1; index >= 0; index--) {
      const node = children[index]!
      const { id, name, visible, locked } = node
      rows.push({ id, name, kind: kind(node), depth, visible, locked, lockedByAncestor, selected: selectedIds.has(id) })
      if (node.childIds.length) visit(id, depth + 1, lockedByAncestor || locked)
    }
  }

  visit(currentPageId, 0, Boolean(graph.closest(currentPageId, node => node.locked)))
  return rows
}
