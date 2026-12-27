<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'
import { safeZoneChoices, safeZoneShape, useEditor, type SafeZoneShape } from '../engine/index.ts'
import { focusCanvas } from './focus.ts'

const editor = useEditor()
const controls = useTemplateRef<HTMLElement>('controls')
const button = useTemplateRef<HTMLButtonElement>('button')
const open = ref(false)
const selected = ref<string | null>(null)
const choices = computed(() => {
  void editor.state.sceneVersion
  return safeZoneChoices(editor)
})
const current = computed(() => choices.value.find(choice => choice.id === selected.value))

watch(choices, list => {
  if (current.value || (list.length && !selected.value)) return
  selected.value = null
  if (!list.length) open.value = false
  if (!controls.value?.matches?.(':focus-within')) return
  if (list.length) button.value?.focus()
  else focusCanvas(editor)
})

function toggle() {
  open.value = !open.value
  button.value?.focus()
}

function keepPanelFocus() {
  // The stage blurs the radio on pointer down. A click on plain text leaves Escape with the canvas.
  if (document.activeElement === document.body) button.value?.focus()
}

function leaveControls(event: FocusEvent) {
  // On a short canvas the panel can reach all the way up to the keyboard hint.
  if ((event.relatedTarget as Element | null)?.tagName === 'CANVAS') open.value = false
}

const shape = computed(() => {
  void editor.state.sceneVersion
  return selected.value ? safeZoneShape(editor, selected.value) : null
})
const overlay = computed(() => {
  if (!shape.value) return null
  const { zoom, panX, panY } = editor.state
  const screen = (rect: SafeZoneShape['frame']) => ({
    x: rect.x * zoom + panX, y: rect.y * zoom + panY,
    width: rect.width * zoom, height: rect.height * zoom,
  })
  const { frame, covered, circle } = shape.value
  if (!circle) return { bands: covered.map(screen) }

  const { x, y, width, height } = screen(frame)
  const crop = screen(circle)
  const radius = crop.width / 2
  const arc = `a ${radius} ${radius} 0 0 1`
  return {
    path: `M ${x} ${y} h ${width} v ${height} h ${-width} Z
           M ${crop.x} ${crop.y + radius} ${arc} ${crop.width} 0 ${arc} ${-crop.width} 0 Z`,
  }
})
</script>

<template>
  <template v-if="choices.length">
    <!-- The engine checks for an overlay in capture, before Escape reaches the panel. -->
    <div ref="controls" class="safe-zones" :data-island-overlay="open ? '' : undefined"
      @mouseup.stop @touchend.stop @focusout="leaveControls" @keydown.esc.stop="open && toggle()">
      <button ref="button" type="button" class="button-secondary" :class="{ selected: current }" aria-label="Safe zones"
        :aria-expanded="open" aria-controls="safe-zones-panel" @click="toggle">
        <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">
          <rect width="12" height="20" x="6" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>
        </svg>
        <span>Safe zones</span>
      </button>
      <div v-if="open" id="safe-zones-panel" role="group" aria-labelledby="safe-zones-heading" @click="keepPanelFocus">
        <h2 id="safe-zones-heading">Show what each app covers</h2>
        <label><input type="radio" name="safe-zone" :checked="!selected" @change="selected = null"> Off</label>
        <template v-for="choice in choices" :key="choice.id">
          <label>
            <input type="radio" name="safe-zone" :value="choice.id" :checked="choice.id === selected"
              :aria-describedby="choice.id === selected ? 'safe-zone-source' : undefined" @change="selected = choice.id">
            {{ choice.label }}
          </label>
          <p v-if="choice.id === selected" id="safe-zone-source">
            Source: {{ choice.source.host }}, read {{ choice.source.checked }}
            <span v-if="!choice.source.official">Not the app's own page</span>
          </p>
        </template>
        <p class="safe-zone-hint">Keep text and faces out of the shaded parts. The shading is not in your download.</p>
      </div>
      <span role="status" class="visually-hidden">{{ current ? 'Showing ' + current.label : 'Safe zones off' }}</span>
    </div>

    <svg v-if="overlay" class="safe-zone-overlay" aria-hidden="true" fill="var(--canvas-stroke-outer)" fill-opacity="0.5"
      stroke="var(--canvas-stroke-outer)" stroke-width="3" stroke-dasharray="4 4">
      <g id="safe-zone-shading">
        <path v-if="overlay.path" :d="overlay.path" fill-rule="evenodd" />
        <rect v-for="(band, index) in overlay.bands" :key="index" v-bind="band" />
      </g>
      <!-- One white pixel down the middle leaves a dark pixel on either side. -->
      <use href="#safe-zone-shading" fill="none" stroke="var(--canvas-stroke-inner)" stroke-width="1" />
    </svg>
  </template>
</template>

<style>
.safe-zone-overlay {
  position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none;
}
.safe-zones {
  position: absolute; left: var(--space-4); bottom: var(--space-4); z-index: 1;
  display: flex; flex-direction: column-reverse; align-items: flex-start; gap: var(--space-2);
  max-width: calc(100% - 2 * var(--space-4)); max-height: calc(100% - 2 * var(--space-4));
  pointer-events: none;
}
.safe-zones .button-secondary { pointer-events: auto; min-height: var(--touch-min); flex: none; }
.safe-zones button:focus-visible { box-shadow: 0 0 0 var(--focus-ring-offset) var(--surface); }
#safe-zones-panel {
  pointer-events: auto; width: var(--width-dock); max-width: 100%; box-sizing: border-box;
  overflow: auto; overflow-wrap: anywhere; padding: var(--space-4); background: var(--surface);
  border: var(--stroke-width) solid var(--line); border-radius: var(--radius-panel); box-shadow: var(--shadow);
}
#safe-zones-heading {
  margin: 0 0 var(--space-2); font-size: var(--text-heading-panel);
  font-weight: var(--weight-semibold); line-height: var(--line-height-heading);
}
#safe-zones-panel label {
  display: flex; align-items: center; gap: var(--space-2); min-height: var(--touch-min);
  border-radius: var(--radius); padding-inline: var(--space-2); cursor: pointer;
}
#safe-zones-panel label:has(:checked) { background: var(--selected); color: var(--accent); }
#safe-zones-panel label:hover { box-shadow: inset 0 0 0 var(--stroke-width) var(--muted); }
#safe-zones-panel label:active { box-shadow: inset 0 0 0 var(--focus-ring-width) var(--ink); }
#safe-zones-panel input { flex: none; margin: 0; accent-color: var(--accent); cursor: pointer; }
#safe-zones-panel p { margin: 0; font-size: var(--text-caption); color: var(--muted); }
#safe-zone-source { padding: var(--space-1) var(--space-2) var(--space-2); }
#safe-zones-panel span { display: block; }
.safe-zone-hint { border-top: var(--stroke-width) solid var(--line); padding-top: var(--space-2); }
@media (width < 480px) {
  .safe-zones .button-secondary { width: var(--touch-min); padding: 0; }
  .safe-zones button span { display: none; }
}
</style>
