<script setup lang="ts">
// The editor's keys need the editor injected, so they live one component below provideEditor.
import { CanvasRoot, CanvasSurface, useEditorKeyboard } from '../engine/index.ts'

const emit = defineEmits<{ failed: [error: unknown] }>()
useEditorKeyboard()
</script>

<template>
  <CanvasRoot @failed="emit('failed', $event)">
    <CanvasSurface style="width: 100%; height: 100%; display: block" />
  </CanvasRoot>
</template>
