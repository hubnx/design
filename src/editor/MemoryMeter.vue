<script setup lang="ts">
import { computed, onUnmounted, shallowRef, useTemplateRef, watch } from 'vue'
import { measureDocumentMemory, useEditor } from '../engine/index.ts'

const editor = useEditor()
const usage = shallowRef<ReturnType<typeof measureDocumentMemory>>()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const full = computed(() => usage.value?.level === 'full')
// Keep a warning just below the limit from rounding up to 100%.
const percent = computed(() => Math.floor((usage.value?.ratio ?? 0) * 100))

function measure() {
  usage.value = measureDocumentMemory(editor.graph)
}

// Replacing the graph also bumps sceneVersion. Batch both signals into one scan.
const graphVersion = shallowRef(0)
const stopGraph = editor.onEditorEvent('graph:replaced', () => { graphVersion.value++ })
onUnmounted(stopGraph)
watch([graphVersion, () => editor.state.sceneVersion], ([graph], [previous], onCleanup) => {
  if (graph !== previous) return measure()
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
        <span v-if="full">This design is at the browser's memory limit. Save as file, then remove or shrink the biggest pictures.</span>
        <span v-else>This design is using {{ percent }}% of what the browser can hold.</span>
      </div>
      <button type="button" class="button-secondary" aria-haspopup="dialog" @click="dialog?.showModal()">Manage memory</button>
    </div>
    <dialog ref="dialog" data-private role="dialog" aria-labelledby="memory-title">
      <header>
        <h2 id="memory-title">Manage memory</h2>
        <button type="button" class="button-quiet" @click="dialog?.close()">Close</button>
      </header>
      <p class="estimate">Estimated memory use <strong>{{ percent }}%</strong></p>
      <div class="track" :class="{ full }" aria-hidden="true">
        <div :style="{ width: Math.min(percent, 100) + '%' }"></div>
      </div>
      <p>{{ usage.nodeCount }} nodes · {{ usage.imageCount }} {{ usage.imageCount === 1 ? 'picture' : 'pictures' }}</p>
      <template v-if="usage.imageCount">
        <h3>Largest pictures</h3>
        <ol>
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
.memory-strip { flex-wrap: wrap; justify-content: space-between; padding-block: var(--space-2); }
.message { display: flex; gap: var(--space-2); align-items: center; }
.warning { color: var(--warn); background: var(--warn-ground); }
dialog {
  box-sizing: border-box; width: min(var(--width-dialog-max), 100% - 2 * var(--gutter-dialog));
  max-height: calc(100dvh - 2 * var(--gutter-dialog)); overflow-wrap: anywhere;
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
li span:last-child { white-space: nowrap; }
</style>
