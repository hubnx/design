<script setup lang="ts">
// Gate 0 test app (plans/2026-11-20 hubnx Design.md › The engine): the smallest shell on OpenPencil 0.17.0,
// one canvas holding one template, so the first load, touch editing and network calls can be measured.
import { reactive } from 'vue'
import { createDefaultEditorState, createEditor } from '@open-pencil/core'
import { renderJSX } from '@open-pencil/core/design-jsx'
import { SceneGraph } from '@open-pencil/scene-graph'
import { provideEditor } from '@open-pencil/vue'
import EditorCanvas from './EditorCanvas.vue'
import template from '../templates/bake-sale-flyer.jsx?raw'

const graph = new SceneGraph()
const page = graph.getPages()[0]
if (!page) throw new Error('Expected an initial page')
const editor = createEditor({ graph, state: reactive(createDefaultEditorState(page.id)) })
provideEditor(editor)

// The checks in gate0/ read this, and place extra layers with `render`.
const gate0 = { editor, loaded: false, readyAt: 0, failed: '', render: (jsx: string, options = {}) => renderJSX(graph, jsx, { parentId: page.id, ...options }) }
Object.assign(window, { gate0 })

async function onReady() {
  await renderJSX(graph, template, { parentId: page!.id })
  editor.zoomToFit?.()
  gate0.loaded = true
  gate0.readyAt = performance.now()
}
</script>

<template>
  <EditorCanvas @ready="onReady" @failed="(error: unknown) => (gate0.failed = String(error))" />
</template>
