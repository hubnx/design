<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import { createDesignEditor, loadTemplateIntoGraph, provideEditor } from '../engine/index.ts'
import { getTemplate } from '../templates/catalogue.ts'
import EditorCanvas from './EditorCanvas.vue'
import { parseEditorLaunch } from './route.ts'

const launch = parseEditorLaunch()
const { editor, graph, page } = createDesignEditor()
provideEditor(editor)
onUnmounted(() => editor.dispose())

const failure = ref<string>()
function showFailure(error: unknown) {
  console.error('canvas-init-failed', error)
  failure.value = `The canvas couldn’t start. ${error instanceof Error ? error.message : String(error)}`
}

async function openTemplate() {
  if (launch.kind !== 'template') return
  const template = getTemplate(launch.template)
  if (!template) {
    failure.value = 'Template not found. Check the link or choose another template.'
    return
  }
  try {
    await loadTemplateIntoGraph(graph, page.id, await template.loadSource())
    editor.zoomToFit()
  } catch (error) {
    console.error('design.template.load_failed', template.id, error)
    failure.value = `Couldn’t open “${template.title}”. Reload the page or choose another template.`
  }
}
</script>

<template>
  <header>
    <a href="/">hubnx Design</a>
    <span v-if="launch.kind === 'job'">{{ launch.job.title }}</span>
    <div id="toolbar"></div>
  </header>
  <div v-if="failure" role="alert">{{ failure }}</div>
  <main>
    <div id="left-panel"></div>
    <div id="canvas"><EditorCanvas @ready="openTemplate" @failed="showFailure" /></div>
    <div id="right-panel"></div>
  </main>
  <div id="dialogs"></div>
</template>

<style>
:root { color-scheme: light dark; font: 100%/1.5 system-ui, sans-serif; }
body { margin: 0; }
#app { height: 100dvh; display: flex; flex-direction: column; }
header { display: flex; align-items: center; gap: 1rem; padding: .75rem 1rem; }
header a { color: inherit; font-weight: 600; }
[role="alert"] { padding: var(--space-3) var(--space-4); background: var(--surface); color: var(--wrong); overflow-wrap: anywhere; }
main { display: flex; flex: 1; min-height: 0; }
#canvas { flex: 1; min-width: 0; overflow: hidden; }
</style>
