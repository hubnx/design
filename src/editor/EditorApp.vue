<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import { createDesignEditor, provideEditor } from '../engine/index.ts'
import EditorCanvas from './EditorCanvas.vue'
import { parseEditorLaunch } from './route.ts'

const launch = parseEditorLaunch()
const { editor } = createDesignEditor()
provideEditor(editor)
onUnmounted(() => editor.dispose())

const failure = ref<string>()
function showFailure(error: unknown) {
  console.error('canvas-init-failed', error)
  failure.value = error instanceof Error ? error.message : String(error)
}
</script>

<template>
  <header>
    <a href="/">hubnx Design</a>
    <span v-if="launch.kind === 'job'">{{ launch.job.title }}</span>
    <div id="toolbar"></div>
  </header>
  <div v-if="failure !== undefined" role="alert">The canvas couldn’t start. {{ failure }}</div>
  <main>
    <div id="left-panel"></div>
    <div id="canvas"><EditorCanvas @failed="showFailure" /></div>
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
[role="alert"] { padding: .75rem 1rem; background: #8b1c1c; color: white; overflow-wrap: anywhere; }
main { display: flex; flex: 1; min-height: 0; }
#canvas { flex: 1; min-width: 0; overflow: hidden; }
</style>
