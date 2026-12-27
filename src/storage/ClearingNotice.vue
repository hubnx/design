<script setup lang="ts">
// A browser can clear what a site saved without asking, so the first save says so, until it is answered.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { savedFileAnnouncement } from '../download/hand-over.ts'
import { clearingNotice } from '../place.ts'
import type { AutosaveController } from './autosave.ts'

const TOLD_KEY = 'design.storage.clearing-told'
const props = defineProps<{ storage: AutosaveController }>()
const emit = defineEmits<{ announce: [message: string] }>()
const wasTold = () => guarded(() => globalThis.localStorage?.getItem(TOLD_KEY)) === 'yes'
const told = ref(wasTold())
const shown = computed(() => props.storage.state.persistent === false && !told.value)

// A copy kept from anywhere answers it: this strip, the toolbar or a Retry.
watch(() => props.storage.state.filesSaved, () => { if (shown.value) answer() })

// So does an answer in another tab.
function onStorage({ key }: StorageEvent) { if (key === TOLD_KEY) told.value = wasTold() }
onMounted(() => window.addEventListener('storage', onStorage))
onUnmounted(() => window.removeEventListener('storage', onStorage))

function guarded<T>(run: () => T) {
  try { return run() } catch (error) { console.error('design.storage.clearing_told_failed', error) }
}
function answer() {
  told.value = true
  guarded(() => globalThis.localStorage?.setItem(TOLD_KEY, 'yes'))
}
async function saveAsFile() {
  if (await props.storage.saveAsFile()) emit('announce', savedFileAnnouncement())
}
</script>

<template>
  <div v-if="shown" class="shell-notice" role="status">
    <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18l-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4m0 4h.01" /></svg>
    <span class="shell-notice-text">{{ clearingNotice }}</span>
    <button type="button" class="button-secondary" :disabled="storage.state.phase !== 'ready'" @click="saveAsFile">Save as file</button>
    <button type="button" class="button-quiet" @click="answer()">Dismiss</button>
  </div>
</template>
