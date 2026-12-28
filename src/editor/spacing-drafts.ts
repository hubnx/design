import { reactive } from 'vue'
import type { Editor, SceneNode } from '../engine/index.ts'

export const spacingFields = [
  ['itemSpacing', 'Gap'], ['paddingTop', 'Padding top'], ['paddingRight', 'Padding right'],
  ['paddingBottom', 'Padding bottom'], ['paddingLeft', 'Padding left'],
] as const
export type Spacing = typeof spacingFields[number][0]
type Drafts = Partial<Record<Spacing, { raw: string; error?: string }>>

/** The editor outlives Designer when a narrow viewport temporarily switches to Easy. */
export function useSpacingDrafts(editor: Editor) {
  // The selection contains copies. Key by the graph node so another file with the same IDs starts fresh.
  const byFrame = new WeakMap<SceneNode, Drafts>()
  function forFrame(id?: string): Drafts {
    const node = id && editor.graph.getNode(id)
    if (!node) return {}
    let drafts = byFrame.get(node)
    if (!drafts) {
      drafts = reactive<Drafts>({})
      byFrame.set(node, drafts)
    }
    return drafts
  }
  function clear(id: string) {
    const node = editor.graph.getNode(id)
    if (node) byFrame.delete(node)
  }
  return { forFrame, clear }
}

export type SpacingDrafts = ReturnType<typeof useSpacingDrafts>
