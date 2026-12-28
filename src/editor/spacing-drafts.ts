import { computed, onUnmounted, ref } from 'vue'
import type { Editor } from '../engine/index.ts'

export const spacingFields = [
  ['itemSpacing', 'Gap'], ['paddingTop', 'Padding top'], ['paddingRight', 'Padding right'],
  ['paddingBottom', 'Padding bottom'], ['paddingLeft', 'Padding left'],
] as const
export type Spacing = typeof spacingFields[number][0]
type Draft = { id: string; raw: string; error?: string }

/** The editor outlives Designer when a narrow viewport temporarily switches to Easy. */
export function useSpacingDrafts(editor: Editor) {
  const drafts = ref<Partial<Record<Spacing, Draft>>>({})
  // Only the field interrupted before blur is still being typed in. Others may have validation errors.
  const pending = computed(() => spacingFields.find(([path]) => drafts.value[path] && !drafts.value[path].error)?.[0])
  const clear = () => { drafts.value = {} }
  onUnmounted(editor.onEditorEvent('selection:changed', clear))
  onUnmounted(editor.onEditorEvent('graph:replaced', clear))
  return { drafts, pending, clear }
}

export type SpacingDrafts = ReturnType<typeof useSpacingDrafts>
