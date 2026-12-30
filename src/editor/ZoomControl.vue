<script setup lang="ts">
import { computed, ref } from 'vue'
import { useEditor } from '../engine/index.ts'

/** `docked`: the last thing in the row of settings under a phone's canvas, where nothing may cover the design. */
defineProps<{ docked?: boolean }>()
const editor = useEditor()
const percent = computed(() => Math.round(editor.state.zoom * 100))
const failed = ref(false)

function zoom(action: () => void) {
  try {
    action()
    failed.value = false
  } catch (error) {
    console.error('design.zoom.failed', error)
    failed.value = true
  }
}
</script>

<template>
  <div class="zoom-control" :class="{ docked }" role="group" aria-label="Zoom" @mouseup.stop @touchend.stop>
    <button type="button" class="icon-button compact" aria-label="Zoom out" title="Zoom out, −"
      @click="zoom(() => editor.zoomToLevel(editor.state.zoom / 1.25))">
      <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14" /></svg>
    </button>
    <button type="button" class="button-quiet percentage" :aria-label="`Zoom to 100 percent, now ${percent} percent`"
      title="100%, Ctrl or Cmd+0" @click="zoom(editor.zoomTo100)">{{ percent }}%</button>
    <button type="button" class="icon-button compact" aria-label="Zoom in" title="Zoom in, +"
      @click="zoom(() => editor.zoomToLevel(editor.state.zoom * 1.25))">
      <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-7-7v14" /></svg>
    </button>
    <button type="button" class="button-quiet" aria-label="Fit the whole design" title="Fit, Shift+1"
      @click="zoom(editor.zoomToFit)">Fit</button>
    <div v-if="failed" class="inline-error" role="alert">
      <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
      <span>Couldn’t zoom.</span>
    </div>
  </div>
</template>

<style scoped>
.zoom-control {
  position: absolute;
  right: var(--space-4);
  bottom: var(--space-4);
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  box-sizing: border-box;
  max-width: calc(100% - 2 * var(--space-4));
  padding: var(--space-1);
  background: var(--surface);
  border: var(--stroke-width) solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
}
.button-quiet { min-width: var(--touch-min); padding-inline: var(--space-1); }
.percentage { font-variant-numeric: var(--font-numeric); }
.inline-error { flex-basis: 100%; justify-content: center; }
.docked { position: static; flex-wrap: nowrap; max-width: none; padding: var(--space-0); border: var(--space-0); box-shadow: none; }
.docked .inline-error { flex-basis: auto; }
</style>

<style>
/* Anchor the zoom control and other overlays inside the canvas stage. */
.canvas-stage { position: relative; }
/* Keep the canvas keyboard hint clear of the buttons while the canvas has focus. */
.zoom-control ~ .canvas-keys { top: var(--space-3); bottom: auto; }
/* A phone's canvas is small, so the zoom control over it hid a corner of the design. It stands in the settings under it there,
  and on the canvas only while Appearance has their place. */
.editor-main[data-band="phone"] .canvas-stage > .zoom-control { display: none; }
#editor-appearance:not([hidden]) ~ .editor-main .canvas-stage > .zoom-control { display: flex; }
</style>
