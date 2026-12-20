<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import { createDesignEditor, loadTemplateIntoGraph, provideEditor } from '../engine/index.ts'
import { getTemplate } from '../templates/catalogue.ts'
import DownloadDialog from '../download/DownloadDialog.vue'
import EditorCanvas from './EditorCanvas.vue'
import { parseEditorLaunch } from './route.ts'

const launch = parseEditorLaunch()
const { editor, graph, page } = createDesignEditor()
provideEditor(editor)
onUnmounted(() => editor.dispose())

const downloadOpen = ref(false)
const failure = ref<string>()
function showFailure(error: unknown) {
  console.error('canvas-init-failed', error)
  failure.value = `The canvas couldn’t start. ${error instanceof Error ? error.message : String(error)}`
}

function onReady() {
  if (launch.kind === 'template') return openTemplate(launch.template)
  if (launch.kind === 'document') return
  const size = launch.kind === 'job'
    ? { width: launch.job.defaultWidth, height: launch.job.defaultHeight }
    : launch.size
  if (!size) return
  editor.createShape('FRAME', 0, 0, size.width, size.height)
  editor.zoomToFit()
}

async function openTemplate(id: string) {
  const template = getTemplate(id)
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
    <div id="toolbar">
      <button class="download" :class="{ secondary: downloadOpen }" aria-haspopup="dialog"
        aria-keyshortcuts="Control+Shift+E Meta+Shift+E" @click="downloadOpen = true">Download</button>
    </div>
  </header>
  <div v-if="failure" role="alert">{{ failure }}</div>
  <main>
    <div id="left-panel"></div>
    <div id="canvas">
      <EditorCanvas :dialog-open="downloadOpen" @ready="onReady" @download="downloadOpen = true" @failed="showFailure" />
    </div>
    <div id="right-panel"></div>
  </main>
  <div id="dialogs"><DownloadDialog v-if="downloadOpen" @close="downloadOpen = false" /></div>
</template>

<style>
body { margin: 0; color: var(--ink); background: var(--page); font: 1rem/var(--line-height-ui) var(--font-ui); }
#app { height: 100dvh; display: flex; flex-direction: column; }
header { display: flex; align-items: center; gap: var(--space-2); padding: 0 var(--space-4); min-height: var(--height-topbar); }
header span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#toolbar { margin-left: auto; }
button.download {
  min-height: var(--height-control); padding: 0 var(--space-4); border: 0; border-radius: var(--radius);
  font: var(--weight-medium) var(--text-control) var(--font-ui); color: var(--on-accent); background: var(--accent);
}
button.download:enabled:hover { background: var(--accent-hover); }
button.download:enabled:active { background: var(--accent-pressed); }
button.download.secondary { color: var(--ink); background: var(--surface-2); }
:focus-visible { outline: var(--focus-ring-width) solid var(--accent); outline-offset: var(--focus-ring-offset); }
@media (max-width: 899px), (pointer: coarse) {
  button.download { min-height: var(--touch-min); padding: 0 var(--space-2); }
}
header a { color: inherit; font-weight: 600; }
#app > [role="alert"] { padding: var(--space-3) var(--space-4); background: var(--surface); color: var(--wrong); overflow-wrap: anywhere; }
main { display: flex; flex: 1; min-height: 0; }
#canvas { flex: 1; min-width: 0; overflow: hidden; }
</style>
