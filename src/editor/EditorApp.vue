<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { createDesignEditor, loadTemplateIntoGraph, provideEditor } from '../engine/index.ts'
import { createPendingFileStore } from '../pending-file.ts'
import { getTemplate } from '../templates/catalogue.ts'
import DownloadDialog from '../download/DownloadDialog.vue'
import ClearingNotice from '../storage/ClearingNotice.vue'
import FileControls from '../storage/FileControls.vue'
import { createAutosaveController } from '../storage/autosave.ts'
import EasyControls from './EasyControls.vue'
import EditorCanvas from './EditorCanvas.vue'
import { parseEditorLaunch } from './route.ts'
import './easy.css'

const launch = parseEditorLaunch()
const { editor, graph, page } = createDesignEditor()
provideEditor(editor)

const initialTemplate = launch.kind === 'template' ? getTemplate(launch.template) : undefined
const initialTitle = launch.kind === 'job' ? launch.job.title : initialTemplate?.title ?? 'Untitled'
const initialJob = launch.kind === 'job' ? launch.job.slug : initialTemplate?.job ?? null
const storage = createAutosaveController(editor, { initialTitle, initialJob })

const canvasReady = ref(false)
const editable = computed(() => canvasReady.value && storage.state.phase === 'ready')
const downloadOpen = ref(false)
function openDownload() { downloadOpen.value = editable.value }
// The dialog is about the design it was opened on, so it goes, with a download still under way, once another starts to open.
watch(editable, ready => { if (!ready) downloadOpen.value = false })
const failure = ref<{ message: string; retry?: () => void } | null>(null)
// A file opened after a failed start leaves that failure behind.
const activeFailure = computed(() => storage.state.phase !== 'failed' ? null : failure.value ?? (storage.state.loadError
  ? { message: storage.state.loadError, retry: launch.kind === 'document' ? () => openSaved(launch.id) : undefined }
  : null))
const historyError = ref<{ action: 'undo' | 'redo'; message: string } | null>(null)

// OpenPencil records typing on Done or a history step. Undo can keep the same edit open.
function editedText() {
  const id = editor.state.editingTextId
  return id ? editor.graph.getNode(id)?.text : undefined
}
function readHistory() {
  return {
    text: editedText(),
    canUndo: editor.undo.canUndo, canRedo: editor.undo.canRedo,
    undo: editor.undo.peekUndo()?.label, redo: editor.undo.peekRedo()?.label,
  }
}
const history = ref(readHistory())
function syncHistory() { history.value = readHistory() }
watch(() => editor.state.editingTextId, syncHistory, { flush: 'sync' })
const pendingText = computed(() => {
  if (!editor.state.editingTextId) return false
  void editor.state.sceneVersion
  return editedText() !== history.value.text
})
const canUndo = computed(() => pendingText.value || history.value.canUndo)
const canRedo = computed(() => !pendingText.value && history.value.canRedo)
const undoStep = computed(() => pendingText.value ? 'Edit text' : history.value.undo)

const onHistoryEvent = () => { historyError.value = null; syncHistory() }
const stopHistory = editor.onEditorEvent('history:changed', onHistoryEvent)
const stopGraph = editor.onEditorEvent('graph:replaced', onHistoryEvent)
onUnmounted(() => { storage.dispose(); stopHistory(); stopGraph(); editor.dispose() })

const undoHint = computed(() => (canUndo.value ? (undoStep.value ? `Undo ${undoStep.value}` : 'Undo') : 'Nothing to undo'))
const redoHint = computed(() => (canRedo.value ? (history.value.redo ? `Redo ${history.value.redo}` : 'Redo') : 'Nothing to redo'))

function runHistory(action: 'undo' | 'redo') {
  historyError.value = null
  try {
    if (action === 'undo') editor.undoAction()
    else editor.redoAction()
  } catch (error) {
    console.error(`design.history.${action}_failed`, error)
    historyError.value = { action, message: action === 'undo' ? 'Couldn’t undo that step.' : 'Couldn’t redo that step.' }
  }
}

function showFailure(error: unknown) {
  storage.markFailed()
  console.error('canvas-init-failed', error)
  failure.value = { message: `The canvas couldn’t start. ${error instanceof Error ? error.message : String(error)}` }
}

function onReady() {
  canvasReady.value = true
  if (launch.kind === 'document') return openSaved(launch.id)
  if (launch.kind === 'template') return openTemplate(launch.template)
  if (launch.kind === 'import') return openImported(launch.key)
  const size = launch.kind === 'job'
    ? { width: launch.job.defaultWidth, height: launch.job.defaultHeight }
    : launch.size
  if (size) {
    try {
      editor.setReadOnly(false) // for our own frame; markReady opens the canvas to the person
      editor.createShape('FRAME', 0, 0, size.width, size.height)
      editor.zoomToFit()
    } catch (error) { return showFailure(error) }
  }
  storage.markReady({ title: initialTitle, job: initialJob })
}

async function openImported(key: string) {
  failure.value = null
  storage.markLoading()
  let file: File | null = null
  try { file = await createPendingFileStore().take(key) }
  catch (error) {
    storage.markFailed()
    console.error('design.import.read_failed', error)
    // The file may still be there, so its address stays too.
    failure.value = {
      message: 'This browser’s storage couldn’t be read, so the file didn’t open. Try again, or choose it with Open.',
      retry: () => openImported(key),
    }
    return
  }
  storage.markFailed() // Open takes over from here, whether this file opens or not
  if (!file) failure.value = { message: 'That file is no longer waiting to open. Choose it again with Open.' }
  // Its key works once. A saved design has put its own address there; anything else would fail on reload.
  if (!file || !(await storage.openFile(file))) window.history.replaceState(null, '', window.location.pathname)
}

function openSaved(id: string) {
  failure.value = null
  void storage.restore(id)
}

async function openTemplate(id: string) {
  failure.value = null
  storage.markLoading()
  const template = getTemplate(id)
  if (!template) { storage.markFailed(); failure.value = { message: 'Template not found. Check the link, choose another template or open a file.' }; return }
  try {
    await loadTemplateIntoGraph(graph, page.id, await template.loadTree())
    editor.zoomToFit()
    storage.markReady({ title: template.title, job: template.job })
  } catch (error) {
    storage.markFailed()
    console.error('design.template.load_failed', template.id, error)
    failure.value = { message: `Couldn’t open “${template.title}”. Try again, choose another template or open a file.`, retry: () => openTemplate(id) }
  }
}
</script>

<template>
  <header class="topbar">
    <div class="topbar-start">
      <a class="brand" href="/">hubnx Design</a>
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
        <FileControls :storage="storage" :canvas-ready="canvasReady" />
        <button type="button" :class="downloadOpen ? 'button-secondary' : 'button-main'" aria-haspopup="dialog"
          aria-keyshortcuts="Control+Shift+E Meta+Shift+E" :disabled="!editable" @click="openDownload">Download</button>
      </div>
    </div>
  </header>
  <div v-if="activeFailure" class="shell-alert" role="alert">
    <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
    <span>{{ activeFailure.message }}</span>
    <button v-if="activeFailure.retry" type="button" class="button-secondary" @click="activeFailure.retry()">Retry</button>
  </div>
  <main class="editor-main">
    <EasyControls v-slot="{ editText }" :canvas-ready="editable">
      <div id="canvas">
        <EditorCanvas :dialog-open="downloadOpen" :editable="editable" :edit-text="editText" @ready="onReady" @download="openDownload" @failed="showFailure" />
      </div>
    </EasyControls>
    <div id="right-panel"></div>
  </main>
  <ClearingNotice :storage="storage" />
  <div id="dialogs"><DownloadDialog v-if="downloadOpen" @close="downloadOpen = false" /></div>
</template>
