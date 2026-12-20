<script setup lang="ts">
// The editor's keys and Easy canvas taps need the editor injected, so they live one component below provideEditor.
import { onMounted, onUnmounted, useTemplateRef } from 'vue'
import { CanvasRoot, CanvasSurface, useEditor, useEditorKeyboard } from '../engine/index.ts'
import { installEasyInput } from './easy-input.ts'

const props = defineProps<{ dialogOpen: boolean }>()
const emit = defineEmits<{ ready: []; failed: [error: unknown]; download: [] }>()
const editor = useEditor()
const stage = useTemplateRef<HTMLElement>('stage')

useEditorKeyboard({
  active: () => !props.dialogOpen,
  ignore: (event) => (event.target as Element | null)?.tagName === 'SELECT',
  shortcuts: [{ id: 'download', keys: 'Mod+Shift+E', run: () => emit('download') }],
})

let stopEasyInput: (() => void) | undefined
onMounted(() => {
  if (stage.value) stopEasyInput = installEasyInput(stage.value, editor, { enabled: () => !props.dialogOpen })
})
onUnmounted(() => stopEasyInput?.())
</script>

<template>
  <div ref="stage" class="canvas-stage">
    <CanvasRoot @ready.once="emit('ready')" @failed="emit('failed', $event)">
      <CanvasSurface style="width: 100%; height: 100%; display: block" />
    </CanvasRoot>
  </div>
</template>
