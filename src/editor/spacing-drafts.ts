import { onUnmounted, reactive } from 'vue'
import { leaveVariables } from '../engine/designer.ts'
import { isLocked } from '../engine/easy.ts'
import type { Editor } from '../engine/index.ts'

export const spacingFields = [
  ['itemSpacing', 'Gap'], ['paddingTop', 'Padding top'], ['paddingRight', 'Padding right'],
  ['paddingBottom', 'Padding bottom'], ['paddingLeft', 'Padding left'],
] as const
export type Spacing = typeof spacingFields[number][0]
type Drafts = Partial<Record<Spacing, { raw: string; error?: string }>>
export const spacingError = 'Couldn’t change the spacing. Try again.'

export function changeFrame(editor: Editor, label: string, apply: () => void) {
  try {
    editor.undo.runBatch(label, apply)
  } catch (error) {
    // A failed commit can leave a layout preview active even after the batch rolls back.
    editor.cancelNodePreviews()
    throw error
  }
}

/** The editor outlives Designer when a narrow viewport temporarily switches to Easy. */
export function useSpacingDrafts(editor: Editor) {
  // Save needs every edited frame, including ones no longer selected. IDs belong to just one graph.
  const byFrame = reactive(new Map<string, Drafts>())
  onUnmounted(editor.onEditorEvent('graph:replaced', () => byFrame.clear()))
  onUnmounted(editor.onEditorEvent('node:deleted', clear))

  function clear(id: string) { byFrame.delete(id) }
  function forFrame(id?: string): Drafts {
    return id ? byFrame.get(id) ?? {} : {}
  }
  function input(id: string, path: Spacing, raw: string) {
    if (!byFrame.has(id)) byFrame.set(id, {})
    byFrame.get(id)![path] = { raw }
  }
  function discard(id: string, path: Spacing) {
    const drafts = forFrame(id)
    delete drafts[path]
    if (!Object.keys(drafts).length) clear(id)
  }
  function commit(id: string, path: Spacing, label: string) {
    const draft = forFrame(id)[path]
    if (!draft) return
    const value = Number(draft.raw)
    if (!draft.raw || !Number.isFinite(value) || (path !== 'itemSpacing' && value < 0)) {
      draft.error = path === 'itemSpacing' ? 'Enter a gap in pixels.' : 'Use zero or more pixels.'
      return
    }
    const node = editor.graph.getNode(id)
    if (node?.type !== 'FRAME' || (node.layoutMode !== 'HORIZONTAL' && node.layoutMode !== 'VERTICAL') ||
        editor.state.hostRestrictions.readOnly || isLocked(editor, id) ||
        (path === 'itemSpacing' && node.primaryAxisAlign === 'SPACE_BETWEEN')) return
    if (node[path] === value) return discard(id, path)
    const step = `${label} ${value} px`
    try {
      changeFrame(editor, step, () => {
        leaveVariables(editor, [id], key => key === path)
        // The layout control targets the selection. Use the same preview on the draft's own frame.
        const preview = editor.beginNodePreview(step)
        preview.update(id, { [path]: value })
        preview.commit()
      })
      discard(id, path)
      return step
    } catch {
      console.error('design.designer.action_failed')
      draft.error = spacingError
    }
  }
  function commitAll() {
    for (const id of byFrame.keys()) {
      for (const [path, label] of spacingFields) commit(id, path, label)
    }
  }
  return { forFrame, input, discard, clear, commit, commitAll }
}

export type SpacingDrafts = ReturnType<typeof useSpacingDrafts>
