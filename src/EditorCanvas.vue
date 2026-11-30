<script setup lang="ts">
// The editor's keys need the editor injected, so they live one component below provideEditor.
import { CanvasRoot, CanvasSurface, useEditorKeyboard } from './engine/index.ts'

defineEmits<{ ready: []; failed: [error: unknown] }>()
useEditorKeyboard()
</script>

<template>
  <CanvasRoot style="position: fixed; inset: 0" @ready="$emit('ready')" @failed="(error: unknown) => $emit('failed', error)">
    <CanvasSurface style="width: 100%; height: 100%; display: block" />
  </CanvasRoot>
</template>
