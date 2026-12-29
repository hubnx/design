<script setup lang="ts">
import { computed, nextTick, onUnmounted, shallowRef, useTemplateRef, watch } from 'vue'
import { measureDocumentMemory, useEditor } from '../engine/index.ts'
import { measureLayerMemory } from '../engine/memory-budget.ts'
import { focusCanvas } from './focus.ts'
import { thePlace } from '../place.ts'

const editor = useEditor()
const usage = shallowRef<ReturnType<typeof measureDocumentMemory>>()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const opener = useTemplateRef<HTMLButtonElement>('opener')
const closeButton = useTemplateRef<HTMLButtonElement>('closeButton')
const retry = useTemplateRef<HTMLButtonElement>('retry')
const cancel = useTemplateRef<HTMLButtonElement>('cancel')
const layers = shallowRef<Awaited<ReturnType<typeof measureLayerMemory>>>([])
const stage = shallowRef<'closed' | 'updating' | 'working' | 'slow' | 'failed' | 'ready'>('closed')
const stale = shallowRef(false)
let request: AbortController | undefined
const full = computed(() => usage.value?.level === 'full')
// Keep a warning just below the limit from rounding up to 100%.
const percent = computed(() => Math.floor((usage.value?.ratio ?? 0) * 100))

watch(stage, next => {
  if (dialog.value?.open && (retry.value || (cancel.value?.matches?.(':focus') && next !== 'slow'))) {
    closeButton.value?.focus()
  }
})

function clearDetails() {
  request?.abort()
  request = undefined
  layers.value = []
  stage.value = 'closed'
}

async function rank() {
  clearDetails()
  if (!dialog.value?.open) return
  stage.value = 'updating'
  if (stale.value) return
  request = new AbortController()
  const { signal } = request
  const working = setTimeout(() => { stage.value = 'working' }, 300)
  const slow = setTimeout(() => { stage.value = 'slow' }, 5000)
  function stopTimers() {
    clearTimeout(working)
    clearTimeout(slow)
  }
  signal.addEventListener('abort', stopTimers, { once: true })
  try {
    const result = await measureLayerMemory(editor.graph, signal)
    if (signal.aborted || !dialog.value?.open) return
    layers.value = result
    stage.value = 'ready'
  } catch {
    if (signal.aborted || !dialog.value?.open) return
    console.error('design.memory.layers_failed')
    stage.value = 'failed'
    await nextTick()
    if (!signal.aborted && dialog.value?.open) retry.value?.focus()
  } finally {
    stopTimers()
    if (request?.signal === signal) request = undefined
  }
}

function show() {
  dialog.value?.showModal()
  void rank()
}

function closed() {
  if (dialog.value?.open) return
  clearDetails()
  opener.value?.focus()
}

function measure() {
  stale.value = false
  usage.value = measureDocumentMemory(editor.graph)
  if (usage.value.level === 'ok') {
    clearDetails()
    if (dialog.value?.open || opener.value?.matches?.(':focus')) {
      dialog.value?.close()
      focusCanvas(editor)
    }
  } else if (dialog.value?.open) void rank()
}

const graphVersion = shallowRef(0)
const stopGraph = editor.onEditorEvent('graph:replaced', () => { graphVersion.value++ })
onUnmounted(() => { stopGraph(); clearDetails() })
// Invalidate immediately, even for an already queued answer. Batch replacement and sceneVersion into one scan.
const revisions = [graphVersion, () => editor.state.sceneVersion, () => editor.state.currentPageId] as const
watch(revisions, () => request?.abort(), { flush: 'sync' })
watch(revisions, ([graph], [previous], onCleanup) => {
  if (graph !== previous) return measure()
  stale.value = true
  if (dialog.value?.open) void rank()
  const timer = setTimeout(measure, 1000)
  onCleanup(() => clearTimeout(timer))
})

function pictureSize(bytes: number) {
  const megabytes = bytes / (1024 * 1024)
  return megabytes < 0.1 ? '<0.1 MB' : `${megabytes.toFixed(1)} MB`
}
</script>

<template>
  <template v-if="usage && usage.level !== 'ok'">
    <div class="shell-alert memory-strip" :class="{ warning: !full }" :role="full ? 'alert' : 'status'">
      <div class="message">
        <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle v-if="full" cx="12" cy="12" r="10" />
          <path v-else d="m21.73 18l-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
          <path d="M12 9v4m0 4h.01" />
        </svg>
        <span v-if="full">This design is at {{ thePlace }}'s memory limit. Save as file, then remove or shrink the biggest pictures.</span>
        <span v-else>This design is using {{ percent }}% of what {{ thePlace }} can hold.</span>
      </div>
      <button ref="opener" type="button" class="button-secondary" aria-haspopup="dialog" @click="show">Manage memory</button>
    </div>
    <dialog ref="dialog" data-private role="dialog" aria-modal="true" aria-labelledby="memory-title"
      @close="closed" @keydown.stop @copy.stop @cut.stop @paste.stop>
      <header>
        <h2 id="memory-title">Manage memory</h2>
        <button ref="closeButton" type="button" class="button-quiet" @click="dialog?.close()">Close</button>
      </header>
      <p class="estimate">Estimated memory use <strong>{{ percent }}%</strong></p>
      <div class="track" :class="{ full }" aria-hidden="true">
        <div :style="{ width: Math.min(percent, 100) + '%' }"></div>
      </div>
      <p>{{ usage.nodeCount }} nodes · {{ usage.imageCount }} {{ usage.imageCount === 1 ? 'picture' : 'pictures' }}</p>
      <h3 id="memory-layers">Largest layers and groups</h3>
      <p>Estimates include children on loaded pages. Groups overlap and pictures can be shared. Don’t add these numbers together.</p>
      <div role="status">
        <p v-if="stage === 'updating'">Updating estimates…</p>
        <p v-else-if="stage === 'working' || stage === 'slow'">Estimating layers…</p>
        <p v-else-if="stage === 'ready' && !layers.length">No layers on loaded pages.</p>
        <span v-else-if="stage === 'ready'" class="visually-hidden">Estimates updated for {{ layers.length }} {{ layers.length === 1 ? 'layer' : 'layers' }}.</span>
      </div>
      <template v-if="stage === 'working' || stage === 'slow'">
        <progress v-if="stage === 'slow'" aria-label="Estimating layers"></progress>
        <button ref="cancel" type="button" class="button-secondary" @click="dialog?.close()">Cancel</button>
      </template>
      <div v-if="stage === 'failed'" class="inline-error" role="alert">
        <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" />
        </svg>
        <span>Couldn’t estimate layers. Try again.</span>
        <button ref="retry" type="button" class="button-secondary" @click="rank">Retry</button>
      </div>
      <ol v-if="layers.length" role="list" aria-labelledby="memory-layers">
        <li v-for="layer in layers" :key="layer.id">
          <span>{{ layer.name }}
            <small>{{ layer.type[0] }}{{ layer.type.slice(1).toLowerCase().replaceAll('_', ' ') }} · {{ layer.pageName }}
              <template v-if="layer.parentName !== layer.pageName"> › {{ layer.parentName }}</template>
              · {{ layer.nodeCount }} {{ layer.nodeCount === 1 ? 'layer' : 'layers' }}
            </small>
          </span>
          <span>{{ pictureSize(layer.bytes) }}</span>
        </li>
      </ol>
      <template v-if="stage !== 'closed' && !stale && usage.imageCount">
        <h3 id="memory-pictures">Largest pictures</h3>
        <ol role="list" aria-labelledby="memory-pictures">
          <li v-for="picture in usage.largestImages" :key="picture.hash">
            <span>{{ picture.name }}</span><span>{{ pictureSize(picture.bytes) }}</span>
          </li>
        </ol>
      </template>
    </dialog>
  </template>
</template>

<style scoped>
.memory-strip, dialog { font-variant-numeric: var(--font-numeric); }
.memory-strip {
  flex-wrap: wrap; justify-content: space-between; padding-block: var(--space-2);
  max-height: calc(var(--visible-height, 100dvh) / 3); overflow: auto;
}
.message { display: flex; gap: var(--space-2); align-items: center; }
.memory-strip button, dialog button { min-height: var(--touch-min); }
.inline-error { margin-top: var(--space-2); }
progress { display: block; width: 100%; height: var(--space-1); margin-block: var(--space-2); accent-color: var(--accent); }
small { display: block; color: var(--muted); font-size: var(--text-caption); }
.warning { color: var(--warn); background: var(--warn-ground); }
dialog {
  box-sizing: border-box; width: min(var(--width-dialog-max), 100% - 2 * var(--gutter-dialog));
  max-height: calc(var(--visible-height, 100dvh) - 2 * var(--gutter-dialog)); overflow: auto; overflow-wrap: anywhere;
  padding: var(--space-4); border: 0; border-radius: var(--radius-panel); box-shadow: var(--shadow);
  background: var(--page); color: var(--ink);
}
header, .estimate, li { display: flex; justify-content: space-between; align-items: baseline; gap: var(--space-2); }
header { align-items: center; margin-bottom: var(--space-4); }
h2, h3 { margin: 0; line-height: var(--line-height-heading); font-weight: var(--weight-semibold); }
h2 { font-size: var(--text-heading-dialog); }
h3 { font-size: var(--text-heading-panel); margin-top: var(--space-6); }
p, ol { padding: 0; margin: var(--space-2) 0 0; }
.track { height: var(--space-1); margin-top: var(--space-2); background: var(--warn-ground); }
.track div { height: 100%; background: var(--warn); }
.track.full div { background: var(--wrong); }
li { padding-block: var(--space-2); border-top: var(--stroke-width) solid var(--line); }
li > span:first-child { min-width: var(--space-0); }
li span:last-child { white-space: nowrap; }
</style>
