<script setup lang="ts">
import { computed, onUnmounted, ref, useTemplateRef } from 'vue'
import { downloadDimensions, useEditor, useSelectionState } from '../engine/index.ts'
import { isLocked } from './easy-input.ts'

defineProps<{ canvasReady: boolean }>()
const editor = useEditor()
const { selectedNode, selectedCount } = useSelectionState()
const openPanel = ref<'text' | null>(null)
const textToolButton = useTemplateRef<HTMLButtonElement>('textToolButton')
type ToolAction = 'place' | 'toggle'
type BarAction = { action: 'edit'; id: string } | { action: 'commit' }
const panelError = ref<{ action: ToolAction; message: string } | null>(null)
const barError = ref<{ request: BarAction; message: string } | null>(null)
// A Retry is for the design it failed on: a layer of the next one can have the same id.
onUnmounted(editor.onEditorEvent('graph:replaced', () => { panelError.value = null; barError.value = null }))

const textToolActive = computed(() => editor.state.activeTool === 'TEXT')
const editingText = computed(() => Boolean(editor.state.editingTextId))
const selectedText = computed(() => (selectedCount.value === 1 && selectedNode.value?.type === 'TEXT' ? selectedNode.value : null))
const selectedTextLocked = computed(() =>
  Boolean(selectedText.value && isLocked(editor, selectedText.value.id)),
)
const pageSize = computed(() => { void editor.state.sceneVersion; return downloadDimensions(editor, 'page', 1) })

function toggleTextPanel() { openPanel.value = openPanel.value === 'text' ? null : 'text'; panelError.value = null }
function closePanel() { openPanel.value = null; panelError.value = null; textToolButton.value?.focus() }

function addText(action: ToolAction) {
  panelError.value = null
  try {
    if (action === 'toggle') {
      editor.setTool(textToolActive.value ? 'SELECT' : 'TEXT')
      return
    }
    const { width, height } = editor.getViewportSize()
    const { x, y } = editor.screenToCanvas(width / 2, height / 2)
    editor.commitTextEdit()
    editor.setTool('SELECT')
    const id = editor.recordEdit({ label: 'Create text', selection: 'restore' }, () => {
      const id = editor.createShape('TEXT', x, y, 0, 0)
      editor.updateNodeWithUndo(id, { textAutoResize: 'WIDTH_AND_HEIGHT' })
      editor.select([id])
      return id
    })
    editText(id)
  } catch (error) {
    console.error('design.easy.text_tool_failed', error)
    panelError.value = { action, message: action === 'place' ? 'Couldn’t add text.' : 'Couldn’t switch to the Text tool.' }
  }
}

function editText(id: string) { runBarAction({ action: 'edit', id }) }

function runBarAction(request: BarAction) {
  const { action } = request
  barError.value = null
  try {
    if (action === 'commit') editor.commitTextEdit()
    else if (!isLocked(editor, request.id)) editor.startTextEditing(request.id)
  } catch (error) {
    console.error('design.easy.text_edit_failed', action, error)
    barError.value = { request, message: action === 'commit' ? 'Couldn’t finish text editing.' : 'Couldn’t open text for editing.' }
  }
}
</script>

<template>
  <div id="left-panel" class="easy-left">
    <nav class="easy-rail" aria-label="Tools">
      <button ref="textToolButton" type="button" class="rail-tool" :class="{ active: openPanel === 'text' }"
        :aria-pressed="openPanel === 'text'" aria-controls="easy-text-panel" title="Text" @click="toggleTextPanel">
        <svg class="icon-rail" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2M9 20h6" /></svg>
        <span class="rail-caption">Text</span>
      </button>
    </nav>
    <section v-if="openPanel === 'text'" id="easy-text-panel" class="easy-panel" aria-labelledby="easy-panel-title" @keydown.esc.stop="closePanel">
      <div class="panel-header">
        <h2 id="easy-panel-title">Text</h2>
        <button type="button" class="icon-button compact" aria-label="Close Text panel" title="Close" @click="closePanel">
          <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
        </button>
      </div>
      <div class="panel-body">
        <button type="button" class="button-secondary panel-action" :disabled="!canvasReady"
          :aria-description="canvasReady ? undefined : 'Waiting for the canvas to start.'"
          :class="{ selected: textToolActive }" :aria-pressed="textToolActive"
          @click="addText($event.detail === 0 && !textToolActive ? 'place' : 'toggle')">
          {{ textToolActive ? 'Cancel text tool' : 'Add text' }}
        </button>
        <p class="panel-hint">{{ textToolActive ? 'Click or tap the canvas to place text.' : 'Click or tap text on the canvas to edit it.' }}</p>
        <div v-if="panelError" class="inline-error" role="alert">
          <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
          <span>{{ panelError.message }}</span>
          <button type="button" class="button-quiet" :disabled="!canvasReady" @click="addText(panelError.action)">Retry</button>
        </div>
      </div>
    </section>
  </div>
  <div class="easy-selection-bar" role="region" aria-label="Selection">
    <template v-if="editingText">
      <span class="selection-label">Editing text</span>
      <button type="button" class="button-secondary" @click="runBarAction({ action: 'commit' })">Done</button>
    </template>
    <template v-else-if="selectedText">
      <span class="selection-label">{{ selectedText.name || 'Text' }}</span>
      <button v-if="!selectedTextLocked" type="button" class="button-secondary" :disabled="!canvasReady" @click="editText(selectedText.id)">Edit text</button>
      <span v-else class="selection-hint">Locked</span>
    </template>
    <template v-else-if="selectedCount > 0">
      <span class="selection-label">{{ selectedCount === 1 ? (selectedNode?.name || 'Selected layer') : `${selectedCount} layers selected` }}</span>
    </template>
    <template v-else>
      <span v-if="pageSize" class="selection-dimensions">{{ pageSize.width }} × {{ pageSize.height }} px</span>
      <span v-else class="selection-hint">Empty page</span>
    </template>
    <div v-if="barError" class="inline-error" role="alert">
      <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
      <span>{{ barError.message }}</span>
      <button type="button" class="button-quiet" :disabled="!canvasReady" @click="runBarAction(barError.request)">Retry</button>
    </div>
  </div>
  <slot :editText="editText" />
</template>
