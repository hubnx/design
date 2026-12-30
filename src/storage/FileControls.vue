<script setup lang="ts">
import { computed, onMounted, onUnmounted, useTemplateRef, watch } from 'vue'
import { savedFileAnnouncement } from '../download/hand-over.ts'
import { OPEN_FILE_ACCEPT } from '../open-formats.ts'
import { isSaveShortcut } from '../editor/focus.ts'
import { here } from '../place.ts'
import type { AutosaveController } from './autosave.ts'

const props = defineProps<{ storage: AutosaveController; canvasReady: boolean }>()
const emit = defineEmits<{ announce: [message: string] }>()
const saveLabels = { saving: 'Saving…', saved: 'Saved', unsaved: 'Unsaved changes', idle: '', error: '' }
watch(() => {
  const { status, saveError, openError, exportErrors, notice } = props.storage.state
  return [status === 'error' ? saveError : saveLabels[status], openError, notice, ...exportErrors]
}, (current, previous) => {
  // A retried export has a fresh error even when its message is the same.
  const seen = new Set(previous)
  const added = current.filter(item => item && !seen.has(item))
  if (added.length) emit('announce', added.map(item => typeof item === 'string' ? item : item?.message).join(' '))
})

const fileInput = useTemplateRef<HTMLInputElement>('fileInput')

const disabled = computed(() => props.storage.state.phase !== 'ready')
// A design that wasn't found, or a template that didn't load, leaves a person's own file to open.
const cannotOpen = computed(() => !props.canvasReady || props.storage.state.phase === 'loading')
// The bar shows the second half only where it has room for it.
const saveWords = computed(() => {
  const { status } = props.storage.state
  return status === 'saved' ? ['Saved', ` ${here}`] : status === 'unsaved' ? ['Unsaved', ' changes'] : [saveLabels[status], '']
})
const alerts = computed(() => {
  const { saveError, openError, exportErrors } = props.storage.state
  const alerts: { key: string | number; message: string; label: string; act: () => void; dismiss?: () => void }[] = []
  if (saveError) alerts.push({ key: 'save', message: saveError, label: 'Retry', act: saveNow })
  if (openError) alerts.push({ key: 'open', message: openError, label: 'Open', act: pickFile })
  for (const { id, message } of exportErrors) {
    alerts.push({ key: id, message, label: 'Retry', act: () => saveAsFile(id), dismiss: () => props.storage.dismissExport(id) })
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

function saveNow() {
  void props.storage.saveNow()
}

async function saveAsFile(id?: number) {
  if (await (id === undefined ? props.storage.saveAsFile() : props.storage.retryExport(id))) {
    emit('announce', savedFileAnnouncement())
  }
}

function onKeydown(event: KeyboardEvent) {
  if (isSaveShortcut(event)) {
    event.preventDefault()
    if ((event.target as Element | null)?.closest('dialog')) return
    if (!disabled.value && !event.isComposing) saveNow()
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
    <input class="title-field" data-private type="text" aria-label="Design title" :disabled="disabled" :value="storage.state.title"
      @input="storage.setTitle(($event.target as HTMLInputElement).value)" @blur="storage.commitTitle()"
      @keydown.enter="($event.target as HTMLInputElement).blur()">
    <span v-if="storage.state.phase === 'loading'" class="save-status" role="status"><span>Opening…</span></span>
    <span v-else class="save-status" :class="{ saved: storage.state.status === 'saved' }" :title="saveWords.join('') || undefined">
      <svg v-if="storage.state.status === 'saved'" class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
      <span>{{ saveWords[0] }}<span class="where">{{ saveWords[1] }}</span></span>
    </span>
    <span v-for="alert in alerts" :key="alert.key" class="inline-error">
      <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
      <span data-private>{{ alert.message }}</span>
      <button type="button" class="button-quiet" @click="alert.act()">{{ alert.label }}</button>
      <button v-if="alert.dismiss" type="button" class="button-quiet" @click="alert.dismiss()">Dismiss</button>
    </span>
    <span v-if="storage.state.notice" class="notice-group">
      <span class="save-notice">
        <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18l-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4m0 4h.01" /></svg>
        <span data-private>{{ storage.state.notice }}</span>
      </span>
      <button type="button" class="button-quiet" @click="storage.dismissNotice()">Dismiss</button>
    </span>
    <input ref="fileInput" type="file" aria-label="Open design" :accept="OPEN_FILE_ACCEPT" :disabled="cannotOpen" hidden @change="onFileChange">
    <button type="button" class="button-secondary" :disabled="cannotOpen" @click="pickFile">Open</button>
    <button type="button" class="button-secondary" :disabled="disabled" @click="saveAsFile()">Save as file</button>
  </div>
</template>
