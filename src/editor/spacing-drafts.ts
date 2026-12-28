import { computed, onUnmounted, reactive } from 'vue'
import { assertNodeEditable, leaveVariables } from '../engine/designer.ts'
import { isLocked } from '../engine/easy.ts'
import type { Editor } from '../engine/index.ts'
import { rememberNodePage } from '../engine/pages.ts'
import type { DraftScope } from '../storage/autosave.ts'
import type { ViewController } from './view.ts'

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
export function useSpacingDrafts(editor: Editor, view: ViewController) {
  // Save needs every edited frame, including ones no longer selected. IDs belong to just one graph.
  const byFrame = reactive(new Map<string, Drafts>())
  onUnmounted(editor.onEditorEvent('graph:replaced', () => byFrame.clear()))
  onUnmounted(editor.onEditorEvent('node:deleted', clear))
  onUnmounted(editor.onEditorEvent('node:updated', (_, changes) => {
    // Undoing a lock must not revive a draft that would then overwrite Redo.
    if (!changes.locked) return
    for (const id of byFrame.keys()) if (isLocked(editor, id)) clear(id)
  }))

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
  function readDraft(id: string, path: Spacing, label: string) {
    const draft = forFrame(id)[path]
    if (!draft) return
    const value = Number(draft.raw)
    if (!draft.raw || !Number.isFinite(value) || (path !== 'itemSpacing' && value < 0)) {
      return { draft, error: path === 'itemSpacing' ? 'Enter a gap in pixels.' : 'Use zero or more pixels.' }
    }
    const node = editor.graph.getNode(id)
    if (node?.type !== 'FRAME' || (node.layoutMode !== 'HORIZONTAL' && node.layoutMode !== 'VERTICAL') ||
        editor.state.hostRestrictions.readOnly || isLocked(editor, id) ||
        (path === 'itemSpacing' && node.primaryAxisAlign === 'SPACE_BETWEEN')) return
    return { draft, value, step: node[path] !== value ? `${label} ${value} px` : undefined }
  }
  function commit(id: string, path: Spacing, label: string) {
    const edit = readDraft(id, path, label)
    if (!edit) return
    if (edit.error) {
      edit.draft.error = edit.error
      return
    }
    const { draft, value, step } = edit
    if (!step) return discard(id, path)
    try {
      const previous = editor.undo.peekUndo()
      const unbind = () => leaveVariables(editor, [id], key => key === path)
      const changes = { [path]: value }
      if (editor.isInteractiveEditing() || editor.undo.isBatching) {
        // Starting another preview cancels a drag. Joining its batch loses the Gap on cancel.
        editor.recordEdit({ label: step, selection: 'keep', ownStep: true }, () => {
          assertNodeEditable(editor.graph, id)
          unbind()
          editor.updateNode(id, changes)
        })
      } else {
        changeFrame(editor, step, () => {
          unbind()
          // The layout control targets the selection. Use the same preview on the draft's own frame.
          const preview = editor.beginNodePreview(step)
          preview.update(id, changes)
          preview.commit()
        })
      }
      rememberNodePage(editor, id, previous)
      discard(id, path)
      return step
    } catch {
      console.error('design.designer.action_failed')
      draft.error = spacingError
      return false
    }
  }
  // An autosave of another edit must leave the number still being typed alone.
  function visible(id: string) {
    const { selectedIds } = editor.state
    return view.showProperties && selectedIds.size === 1 && selectedIds.has(id)
  }
  function* fields(scope: DraftScope) {
    for (const id of byFrame.keys()) {
      if (scope === 'hidden' && visible(id)) continue
      for (const [path, label] of spacingFields) yield { id, path, label }
    }
  }
  // Undo takes the last step that committing the hidden fields will record.
  const hiddenStep = computed(() => {
    if (!byFrame.size) return
    void editor.state.sceneVersion // A frame may have been locked or changed since the field disappeared.
    let step: string | undefined
    for (const { id, path, label } of fields('hidden')) {
      step = readDraft(id, path, label)?.step ?? step
    }
    return step
  })
  const hasHiddenChanges = () => !!hiddenStep.value
  function commitAll(scope: DraftScope) {
    for (const { id, path, label } of fields(scope)) {
      if (commit(id, path, label) === false) return spacingError
    }
  }
  return { forFrame, input, discard, clear, commit, commitAll, hasHiddenChanges, hiddenStep }
}

export type SpacingDrafts = ReturnType<typeof useSpacingDrafts>
