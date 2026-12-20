<script setup lang="ts">
// The editor's keys need the editor injected, so they live one component below provideEditor.
import { CanvasRoot, CanvasSurface, useEditorKeyboard } from '../engine/index.ts'

const emit = defineEmits<{ ready: []; failed: [error: unknown] }>()
useEditorKeyboard()
</script>

<template>
  <CanvasRoot @ready="emit('ready')" @failed="emit('failed', $event)">
    <CanvasSurface style="width: 100%; height: 100%; display: block" />
  </CanvasRoot>
</template>
