<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { createDesignEditor, loadTemplateIntoGraph, provideEditor } from '../engine/index.ts'
import { getTemplate } from '../templates/catalogue.ts'
import DownloadDialog from '../download/DownloadDialog.vue'
import EasyControls from './EasyControls.vue'
import EditorCanvas from './EditorCanvas.vue'
import { parseEditorLaunch } from './route.ts'
import './easy.css'

const launch = parseEditorLaunch()
const { editor, graph, page } = createDesignEditor()
provideEditor(editor)

const downloadOpen = ref(false)
const failure = ref<{ message: string; retry?: () => void } | null>(null)
const historyError = ref<{ action: 'undo' | 'redo'; message: string } | null>(null)
const canUndo = ref(editor.undo.canUndo)
const canRedo = ref(editor.undo.canRedo)
const undoStep = ref<string | null>(editor.undo.peekUndo()?.label ?? null)
const redoStep = ref<string | null>(editor.undo.peekRedo()?.label ?? null)

function syncHistory() {
  canUndo.value = editor.undo.canUndo
  canRedo.value = editor.undo.canRedo
  undoStep.value = editor.undo.peekUndo()?.label ?? null
  redoStep.value = editor.undo.peekRedo()?.label ?? null
}

const onHistoryEvent = () => { historyError.value = null; syncHistory() }
const stopHistory = editor.onEditorEvent('history:changed', onHistoryEvent)
const stopGraph = editor.onEditorEvent('graph:replaced', onHistoryEvent)
onUnmounted(() => { stopHistory(); stopGraph(); editor.dispose() })

const undoHint = computed(() => (canUndo.value ? (undoStep.value ? `Undo ${undoStep.value}` : 'Undo') : 'Nothing to undo'))
const redoHint = computed(() => (canRedo.value ? (redoStep.value ? `Redo ${redoStep.value}` : 'Redo') : 'Nothing to redo'))

function runHistory(action: 'undo' | 'redo') {
  historyError.value = null
  try {
    if (action === 'undo') editor.undoAction()
    else editor.redoAction()
    syncHistory()
  } catch (error) {
    console.error(`design.history.${action}_failed`, error)
    historyError.value = { action, message: action === 'undo' ? 'Couldn’t undo that step.' : 'Couldn’t redo that step.' }
  }
}

function showFailure(error: unknown) {
  console.error('canvas-init-failed', error)
  failure.value = { message: `The canvas couldn’t start. ${error instanceof Error ? error.message : String(error)}` }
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
  failure.value = null
  const template = getTemplate(id)
  if (!template) { failure.value = { message: 'Template not found. Check the link or choose another template.' }; return }
  try {
    await loadTemplateIntoGraph(graph, page.id, await template.loadSource())
    editor.zoomToFit()
  } catch (error) {
    console.error('design.template.load_failed', template.id, error)
    failure.value = { message: `Couldn’t open “${template.title}”. Reload the page or choose another template.`, retry: () => openTemplate(id) }
  }
}
</script>

<template>
  <header class="topbar">
    <div class="topbar-start">
      <a class="brand" href="/">hubnx Design</a>
      <span v-if="launch.kind === 'job'" class="doc-name">{{ launch.job.title }}</span>
    </div>
    <div id="toolbar">
      <div class="toolbar-group" role="group" aria-label="History">
        <button type="button" class="icon-button" :disabled="!canUndo" :aria-label="canUndo ? undoHint : 'Undo'"
          :aria-description="canUndo ? undefined : 'Nothing to undo'" :title="undoHint"
          aria-keyshortcuts="Control+Z Meta+Z" @click="runHistory('undo')">
          <svg class="icon-toolbar" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" /></svg>
        </button>
        <button type="button" class="icon-button" :disabled="!canRedo" :aria-label="canRedo ? redoHint : 'Redo'"
          :aria-description="canRedo ? undefined : 'Nothing to redo'" :title="redoHint"
          aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z" @click="runHistory('redo')">
          <svg class="icon-toolbar" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 14l5-5l-5-5" /><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13" /></svg>
        </button>
        <span v-if="historyError" class="inline-error" role="alert">
          <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
          <span>{{ historyError.message }}</span>
          <button type="button" class="button-quiet" @click="runHistory(historyError.action)">Retry</button>
        </span>
      </div>
      <div class="toolbar-group">
        <button type="button" :class="downloadOpen ? 'button-secondary' : 'button-main'" aria-haspopup="dialog"
          aria-keyshortcuts="Control+Shift+E Meta+Shift+E" @click="downloadOpen = true">Download</button>
      </div>
    </div>
  </header>
  <div v-if="failure" class="shell-alert" role="alert">
    <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
    <span>{{ failure.message }}</span>
    <button v-if="failure.retry" type="button" class="button-secondary" @click="failure.retry()">Retry</button>
  </div>
  <main class="editor-main">
    <EasyControls />
    <div id="canvas">
      <EditorCanvas :dialog-open="downloadOpen" @ready="onReady" @download="downloadOpen = true" @failed="showFailure" />
    </div>
    <div id="right-panel"></div>
  </main>
  <div id="dialogs"><DownloadDialog v-if="downloadOpen" @close="downloadOpen = false" /></div>
</template>
