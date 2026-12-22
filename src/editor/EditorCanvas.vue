<script setup lang="ts">
// The editor's keys and Easy canvas taps need the editor injected, so they live one component below provideEditor.
import { onMounted, onUnmounted, useTemplateRef } from 'vue'
import { CanvasRoot, CanvasSurface, useEditor, useEditorKeyboard } from '../engine/index.ts'
import { isLocked, layerKeys, layersOf, skipLocked } from '../engine/easy.ts'
import { installEasyInput } from './easy-input.ts'
import { focusSettings, switchFocus } from './focus.ts'

const props = defineProps<{ dialogOpen: boolean; editable: boolean; editText: (id: string) => void }>()
const emit = defineEmits<{ ready: []; failed: [error: unknown]; download: [] }>()
const editor = useEditor()
const stage = useTemplateRef<HTMLElement>('stage')

useEditorKeyboard({
  active: () => !props.dialogOpen && !!editor.textEditor,
  ignore(event) {
    const target = event.target as Element | null
    // With nothing selected, Tab leaves the canvas, so focus is never trapped there.
    if (event.key === 'Tab' && (target?.tagName === 'BODY' || (target?.tagName === 'CANVAS' && !editor.state.selectedIds.size))) return true
    // The engine listens on window in capture, before the panel or the bar can take Escape.
    if (event.key === 'Escape' && target?.closest('.easy-panel, .easy-selection-bar')) return true
    // The engine binds the arrows apart from its shortcuts, so only this holds them back from locked layers.
    return target?.tagName === 'SELECT' || (event.key.startsWith('Arrow') && skipLocked(editor))
  },
  shortcuts: [
    { id: 'download', keys: 'Mod+Shift+E', run: () => emit('download') },
    { id: 'skip-locked', keys: layerKeys, run: () => skipLocked(editor) },
    { id: 'open-layer', keys: 'Enter', run: openLayer },
    { id: 'settings', keys: ['F6', 'Shift+F6'], global: true, run: () => switchFocus(editor) },
  ],
})

// The engine's Enter selects every child, locked and hidden ones too, which Tab can't narrow to one.
function openLayer() {
  const { selectedIds, penState, nodeEditState, currentPageId } = editor.state
  if (penState || nodeEditState) return false
  const open = (id: string) => layersOf(editor, id).filter(child => child.visible && !isLocked(editor, child.id))
  if (selectedIds.size > 1) {
    const inside = [...selectedIds].filter(id => !isLocked(editor, id)).flatMap(open)
    if (inside.length) editor.select(inside.map(child => child.id))
    return
  }
  const node = editor.getSelectedNode()
  if (node && isLocked(editor, node.id)) return
  if (node && !node.childIds.length) return node.type === 'TEXT' || node.type === 'VECTOR' ? false : focusSettings()
  const top = open(node?.id ?? currentPageId).at(-1)
  if (top) editor.select([top.id])
}

let stopEasyInput: (() => void) | undefined
onMounted(() => {
  if (stage.value) stopEasyInput = installEasyInput(stage.value, editor, { enabled: () => props.editable && !props.dialogOpen, editText: props.editText })
})
onUnmounted(() => stopEasyInput?.())
</script>

<template>
  <div ref="stage" class="canvas-stage">
    <CanvasRoot @ready.once="emit('ready')" @failed="emit('failed', $event)">
      <CanvasSurface tabindex="0" aria-label="Design canvas" aria-describedby="canvas-keys" style="width: 100%; height: 100%; display: block" />
    </CanvasRoot>
    <p id="canvas-keys" class="canvas-keys">Enter opens or edits a layer. Tab goes to the next. F6 goes to its settings. Esc lets go.</p>
  </div>
</template>
