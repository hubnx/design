<script setup lang="ts">
// The editor's keys and Easy canvas taps need the editor injected, so they live one component below provideEditor.
import { onMounted, onUnmounted, useTemplateRef } from 'vue'
import { CanvasRoot, CanvasSurface, useEditor, useEditorKeyboard } from '../engine/index.ts'
import { endEdits } from '../engine/document-io.ts'
import { isLocked } from '../engine/easy.ts'
import { installEasyInput } from './easy-input.ts'
import type { EditorView } from './view.ts'

const props = defineProps<{ dialogOpen: boolean; editable: boolean; view: EditorView; editText: (id: string) => void }>()
const emit = defineEmits<{ ready: []; failed: [error: unknown]; download: [] }>()
const editor = useEditor()
const stage = useTemplateRef<HTMLElement>('stage')

useEditorKeyboard({
  active: () => !props.dialogOpen && !!editor.textEditor,
  ignore(event) {
    const target = event.target as Element | null
    // Arrows nudge the artwork only from the canvas or the page itself; a focused control keeps them.
    if (event.key?.startsWith('Arrow') && target && target.tagName !== 'CANVAS' && target.tagName !== 'BODY') return true
    // With nothing selected, Tab leaves the canvas, so focus is never trapped there.
    if (event.key === 'Tab' && (target?.tagName === 'BODY' || (target?.tagName === 'CANVAS' && !editor.state.selectedIds.size))) return true
    // The engine listens on window in capture, before the panel can stop Escape.
    if (event.key === 'Escape' && target?.closest('.easy-panel, #designer-properties')) return true
    const selected = event.key === 'Enter' && editor.getSelectedNode()
    return target?.tagName === 'SELECT' || target?.tagName === 'INPUT' || Boolean(selected && isLocked(editor, selected.id))
  },
  shortcuts: [
    { id: 'download', keys: 'Mod+Shift+E', run: () => emit('download') },
    { id: 'open-layer', keys: 'Enter', run: openLayer },
    // Declines, so the engine's own shortcut still changes the page.
    { id: 'end-edits-on-page-key', keys: ['PageUp', 'PageDown'], run: () => { endEdits(editor); return false } },
  ],
})

// In Easy the engine's Enter, which selects every child, leaves Tab no single one to move from; open onto the topmost alone.
function openLayer() {
  if (props.view !== 'easy' || editor.state.selectedIds.size > 1) return false
  const parent = editor.getSelectedNode()?.id ?? editor.state.currentPageId
  const top = editor.graph.getChildren(parent).findLast(child => child.visible)
  if (!top) return false
  editor.select([top.id])
}

let stopEasyInput: (() => void) | undefined
onMounted(() => {
  if (stage.value) stopEasyInput = installEasyInput(stage.value, editor, {
    enabled: () => props.editable && !props.dialogOpen && props.view === 'easy', editText: props.editText,
  })
})
onUnmounted(() => stopEasyInput?.())
</script>

<template>
  <div ref="stage" class="canvas-stage">
    <CanvasRoot @ready.once="emit('ready')" @failed="emit('failed', $event)">
      <CanvasSurface tabindex="0" aria-label="Design canvas" style="width: 100%; height: 100%; display: block" />
    </CanvasRoot>
  </div>
</template>
