<script setup lang="ts">
import { getCurrentInstance, onMounted, onUnmounted, ref, useTemplateRef, withCtx } from 'vue'
import { useEditor } from '../engine/index.ts'
import { inField } from './focus.ts'
import ShortcutsDialog from './ShortcutsDialog.vue'

const open = ref(false)
const opener = useTemplateRef<HTMLButtonElement>('opener')
// A window listener runs outside setup. Keep the component context for useEditor's injection on demand.
const editingText = withCtx(() => useEditor().state.editingTextId, getCurrentInstance())

function show() {
  // Give the browser a focus target to restore even when ? opened the dialog.
  opener.value?.focus()
  open.value = true
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey) return
  if (inField(event) || (event.target as Element | null)?.closest?.('dialog') || editingText()) return
  event.preventDefault()
  show()
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  const target = window
  onMounted(() => target.addEventListener('keydown', onKeydown))
  onUnmounted(() => target.removeEventListener('keydown', onKeydown))
}
</script>

<template>
  <button ref="opener" type="button" class="icon-button" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)"
    aria-haspopup="dialog" aria-keyshortcuts="?" @click="show">
    <svg class="icon-toolbar" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">
      <path d="M10 8h.01M12 12h.01M14 8h.01M16 12h.01M18 8h.01M6 8h.01M7 16h10m-9-4h.01"/>
      <rect width="20" height="16" x="2" y="4" rx="2"/>
    </svg>
  </button>
  <ShortcutsDialog v-if="open" @close="open = false" />
</template>

<style scoped>
@media (max-width: 899px) {
  .icon-button { display: none; }
}
</style>
