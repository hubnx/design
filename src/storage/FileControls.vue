<script setup lang="ts">
import { computed, onMounted, onUnmounted, useTemplateRef } from 'vue'
import { OPEN_FILE_ACCEPT } from '../open-formats.ts'
import type { AutosaveController } from './autosave.ts'

const props = defineProps<{ storage: AutosaveController; canvasReady: boolean }>()
const fileInput = useTemplateRef<HTMLInputElement>('fileInput')

const disabled = computed(() => props.storage.state.phase !== 'ready')
// A design that wasn't found, or a template that didn't load, leaves a person's own file to open.
const cannotOpen = computed(() => !props.canvasReady || props.storage.state.phase === 'loading')
const alerts = computed(() => {
  const { saveError, openError, exportErrors } = props.storage.state
  const alerts: { key: string | number; message: string; label: string; act: () => void; dismiss?: () => void }[] = []
  if (saveError) alerts.push({ key: 'save', message: saveError, label: 'Retry', act: () => void props.storage.saveNow() })
  if (openError) alerts.push({ key: 'open', message: openError, label: 'Open', act: pickFile })
  for (const { id, message } of exportErrors) {
    alerts.push({ key: id, message, label: 'Retry', act: () => void props.storage.retryExport(id), dismiss: () => props.storage.dismissExport(id) })
  }
  return alerts
})

function pickFile() { fileInput.value?.click() }

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement | null
  const file = input?.files?.[0]
  if (input) input.value = ''
  if (file) void props.storage.openFile(file)
}

function onKeydown(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 's') {
    event.preventDefault()
    if (!disabled.value) void props.storage.saveNow()
  }
}

onMounted(() => {
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('keydown', onKeydown)
  }
})
onUnmounted(() => {
  if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
    window.removeEventListener('keydown', onKeydown)
  }
})
</script>

<template>
  <div class="file-controls" role="group" aria-label="File">
    <input class="title-field" type="text" aria-label="Design title" :disabled="disabled" :value="storage.state.title"
      @input="storage.setTitle(($event.target as HTMLInputElement).value)" @blur="storage.commitTitle()"
      @keydown.enter="($event.target as HTMLInputElement).blur()">
    <span v-if="storage.state.phase === 'loading'" class="save-status" role="status">Opening…</span>
    <span v-else-if="storage.state.status === 'saved'" class="save-status saved" role="status">
      <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
      <span>Saved in this browser</span>
    </span>
    <span v-else-if="storage.state.status === 'saving'" class="save-status" role="status">Saving…</span>
    <span v-else-if="storage.state.status === 'unsaved'" class="save-status" role="status">Unsaved changes</span>
    <span v-for="alert in alerts" :key="alert.key" class="inline-error" role="alert">
      <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
      <span>{{ alert.message }}</span>
      <button type="button" class="button-quiet" @click="alert.act()">{{ alert.label }}</button>
      <button v-if="alert.dismiss" type="button" class="button-quiet" @click="alert.dismiss()">Dismiss</button>
    </span>
    <span v-if="storage.state.notice" class="notice-group" role="status">
      <span class="save-notice">
        <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18l-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4m0 4h.01" /></svg>
        <span>{{ storage.state.notice }}</span>
      </span>
      <button type="button" class="button-quiet" @click="storage.dismissNotice()">Dismiss</button>
    </span>
    <input ref="fileInput" type="file" :accept="OPEN_FILE_ACCEPT" :disabled="cannotOpen" hidden @change="onFileChange">
    <button type="button" class="button-secondary" :disabled="cannotOpen" @click="pickFile">Open</button>
    <button type="button" class="button-secondary" :disabled="disabled" @click="storage.saveAsFile()">Save as file</button>
  </div>
</template>
