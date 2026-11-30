<script setup lang="ts">
// Gate 0 test app (plans/2026-11-20 hubnx Design.md › The engine): the smallest shell on OpenPencil, one canvas
// holding one template, so the first load, touch editing and network calls can be measured.
import { createDesignEditor, provideEditor } from './engine/index.ts'
import EditorCanvas from './EditorCanvas.vue'
import template from '../templates/bake-sale-flyer.jsx?raw'

const { editor, render } = createDesignEditor()
provideEditor(editor)

// The checks in gate0/ read this, and place extra layers with `render`.
const gate0 = { editor, loaded: false, readyAt: 0, failed: '', render }
Object.assign(window, { gate0 })

async function onReady() {
  await render(template)
  editor.zoomToFit?.()
  gate0.loaded = true
  gate0.readyAt = performance.now()
}
</script>

<template>
  <EditorCanvas @ready="onReady" @failed="(error: unknown) => (gate0.failed = String(error))" />
</template>
