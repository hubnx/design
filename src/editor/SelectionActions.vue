<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useEditor, useSelectionState } from '../engine/index.ts'
import { isLocked } from '../engine/easy.ts'

const editor = useEditor()
const { selectedNode, selectedCount } = useSelectionState()
const duplicateButton = useTemplateRef<HTMLButtonElement>('duplicateButton')
const deletedName = ref<string | null>(null)
const actionError = ref<{ label: string; fn: () => void } | null>(null)

// Check selectedCount first in every computed so empty-selection test fakes need no extra editor methods.
const showActions = computed(() => selectedCount.value > 0 && !editor.state.editingTextId)
const showDeleted = computed(() => selectedCount.value === 0 && deletedName.value !== null)
const isSingle = computed(() => selectedCount.value === 1)
const targetName = computed(() =>
  selectedCount.value === 1 ? (selectedNode.value?.name || 'layer') : `${selectedCount.value} layers`,
)

const anyLocked = computed(() => {
  if (selectedCount.value === 0) return false
  void editor.state.sceneVersion
  if (selectedNode.value?.locked) return true
  for (const id of editor.state.selectedIds) {
    if (isLocked(editor, id)) return true
  }
  return false
})
const selfLocked = computed(() => selectedCount.value === 1 && Boolean(selectedNode.value?.locked))
const groupLocked = computed(() => isSingle.value && anyLocked.value && !selfLocked.value)
const lockReason = computed(() => {
  if (selectedCount.value === 0 || !anyLocked.value) return undefined
  if (groupLocked.value) return 'Locked by its group'
  return isSingle.value ? 'Unlock layer first' : 'Selection includes a locked layer'
})

watch([selectedCount, () => selectedNode.value?.id], ([count]) => {
  if (count > 0) deletedName.value = null
  actionError.value = null
})

function run(label: string, fn: () => void) {
  actionError.value = null
  try {
    fn()
  } catch (error) {
    console.error('design.selection_actions.failed', error)
    actionError.value = { label, fn }
  }
}

function duplicate() {
  run('duplicate', () => {
    editor.duplicateSelected()
    duplicateButton.value?.focus()
  })
}

function bringForward() { run('bring forward', () => editor.bringForward()) }
function sendBackward() { run('send backward', () => editor.sendBackward()) }
function toggleLock() { run(selfLocked.value ? 'unlock' : 'lock', () => editor.toggleLock()) }

function remove() {
  const name = targetName.value
  run('delete', () => {
    // Capture the name before deleteSelected removes the layer from the graph.
    deletedName.value = name
    try {
      editor.deleteSelected()
    } catch (error) {
      deletedName.value = null
      throw error
    }
  })
}

function undoDelete() {
  run('undo delete', () => {
    editor.undoAction()
    deletedName.value = null
  })
}
</script>

<template>
  <div v-if="showActions || showDeleted" class="selection-actions" role="group" aria-label="Layer actions">
    <template v-if="showActions">
      <button ref="duplicateButton" type="button" class="button-secondary" :disabled="anyLocked"
        :aria-label="`Duplicate ${targetName}`" :aria-description="lockReason" @click="duplicate">
        <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
        <span>Duplicate</span>
      </button>
      <button v-if="isSingle" type="button" class="button-secondary" :disabled="anyLocked"
        :aria-label="`Bring ${targetName} forward`" :aria-description="lockReason" @click="bringForward">
        <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12l7-7l7 7m-7 7V5" /></svg>
        <span>Forward</span>
      </button>
      <button v-if="isSingle" type="button" class="button-secondary" :disabled="anyLocked"
        :aria-label="`Send ${targetName} backward`" :aria-description="lockReason" @click="sendBackward">
        <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14m7-7l-7 7l-7-7" /></svg>
        <span>Backward</span>
      </button>
      <button v-if="isSingle" type="button" class="button-secondary" :disabled="groupLocked"
        :aria-label="`${anyLocked ? 'Unlock' : 'Lock'} ${targetName}`"
        :aria-description="groupLocked ? 'Locked by its group' : undefined" @click="toggleLock">
        <svg v-if="anyLocked" class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 9.9-1" /></svg>
        <svg v-else class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
        <span>{{ anyLocked ? 'Unlock' : 'Lock' }}</span>
      </button>
      <button type="button" class="button-secondary danger" :disabled="anyLocked"
        :aria-label="`Delete ${targetName}`" :aria-description="lockReason" @click="remove">
        <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 11v6m4-6v6m5-11v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
        <span>Delete</span>
      </button>
      <span v-if="groupLocked" class="selection-hint">Locked by its group</span>
    </template>
    <template v-else-if="showDeleted">
      <span role="status">Deleted {{ deletedName }}</span>
      <button type="button" class="button-quiet" :aria-label="`Undo delete ${deletedName}`" @click="undoDelete">Undo</button>
    </template>
    <div v-if="actionError" class="inline-error" role="alert">
      <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
      <span>Couldn’t {{ actionError.label }}.</span>
      <button type="button" class="button-quiet" @click="run(actionError.label, actionError.fn)">Retry</button>
    </div>
  </div>
</template>

<style scoped>
.selection-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.danger {
  color: var(--wrong);
  border: var(--stroke-width) solid var(--wrong);
  background: transparent;
}

.danger:enabled:hover {
  background: transparent;
  box-shadow: inset var(--space-0) var(--space-0) var(--space-0) var(--stroke-width) var(--wrong);
}

.danger:enabled:active {
  background: transparent;
  box-shadow: inset var(--space-0) var(--space-0) var(--space-0) var(--focus-ring-width) var(--wrong);
}

.danger:disabled {
  color: var(--muted);
  border-color: var(--muted);
  background: transparent;
  box-shadow: none;
}

@media (max-width: 899px), (max-height: 499px) and (orientation: landscape), (pointer: coarse) {
  .selection-actions button {
    min-height: var(--touch-min);
  }
}
</style>
