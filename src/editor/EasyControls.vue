<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue'
import { downloadDimensions, useEditor, useSelectionState } from '../engine/index.ts'

const editor = useEditor()
const { selectedNode, selectedCount } = useSelectionState()
const openPanel = ref<'text' | null>(null)
const textToolButton = useTemplateRef<HTMLButtonElement>('textToolButton')
const panelError = ref<string | null>(null)
const barError = ref<{ action: 'edit' | 'commit'; message: string } | null>(null)

const textToolActive = computed(() => editor.state.activeTool === 'TEXT')
const editingText = computed(() => Boolean(editor.state.editingTextId))
const selectedText = computed(() => (selectedCount.value === 1 && selectedNode.value?.type === 'TEXT' ? selectedNode.value : null))
const selectedTextLocked = computed(() =>
  Boolean(selectedText.value && (selectedText.value.locked || editor.graph.closest(selectedText.value.id, (node) => node.locked))),
)
const pageSize = computed(() => { void editor.state.sceneVersion; return downloadDimensions(editor, 'page', 1) })

function toggleTextPanel() { openPanel.value = openPanel.value === 'text' ? null : 'text'; panelError.value = null }
function closePanel() { openPanel.value = null; panelError.value = null; textToolButton.value?.focus() }

function toggleAddText() {
  panelError.value = null
  try { editor.setTool(textToolActive.value ? 'SELECT' : 'TEXT') }
  catch (error) { console.error('design.easy.text_tool_failed', error); panelError.value = 'Couldn’t switch to the Text tool.' }
}

function runBarAction(action: 'edit' | 'commit') {
  barError.value = null
  try {
    if (action === 'commit') editor.commitTextEdit()
    else if (selectedText.value && !selectedTextLocked.value) editor.startTextEditing(selectedText.value.id)
  } catch (error) {
    console.error('design.easy.text_edit_failed', action, error)
    barError.value = { action, message: action === 'commit' ? 'Couldn’t finish text editing.' : 'Couldn’t open text for editing.' }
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
        <button type="button" class="button-secondary panel-action" :class="{ selected: textToolActive }" :aria-pressed="textToolActive" @click="toggleAddText">
          {{ textToolActive ? 'Cancel text tool' : 'Add text' }}
        </button>
        <p class="panel-hint">{{ textToolActive ? 'Click or tap the canvas to place text.' : 'Click or tap text on the canvas to edit it.' }}</p>
        <div v-if="panelError" class="inline-error" role="alert">
          <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
          <span>{{ panelError }}</span>
          <button type="button" class="button-quiet" @click="toggleAddText">Retry</button>
        </div>
      </div>
    </section>
  </div>
  <div class="easy-selection-bar" role="region" aria-label="Selection">
    <template v-if="editingText">
      <span class="selection-label">Editing text</span>
      <button type="button" class="button-secondary" @click="runBarAction('commit')">Done</button>
    </template>
    <template v-else-if="selectedText">
      <span class="selection-label">{{ selectedText.name || 'Text' }}</span>
      <button v-if="!selectedTextLocked" type="button" class="button-secondary" @click="runBarAction('edit')">Edit text</button>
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
      <button type="button" class="button-quiet" @click="runBarAction(barError.action)">Retry</button>
    </div>
  </div>
</template>
