<script setup lang="ts">
// The editor's keys need the editor injected, so they live one component below provideEditor.
import { CanvasRoot, CanvasSurface, useEditorKeyboard } from '../engine/index.ts'

const props = defineProps<{ dialogOpen: boolean }>()
const emit = defineEmits<{ ready: []; failed: [error: unknown]; download: [] }>()
useEditorKeyboard({
  active: () => !props.dialogOpen,
  shortcuts: [{ id: 'download', keys: 'Mod+Shift+E', run: () => emit('download') }],
})
</script>

<template>
  <CanvasRoot @ready.once="emit('ready')" @failed="emit('failed', $event)">
    <CanvasSurface style="width: 100%; height: 100%; display: block" />
  </CanvasRoot>
</template>
