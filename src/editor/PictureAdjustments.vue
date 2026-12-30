<script setup lang="ts">
import { onBeforeUnmount, reactive, ref, shallowRef, useId, watch } from 'vue'
import { useEditor } from '../engine/index.ts'
import { adjustmentFailure, adjustments, adjustmentValue, adjustPicture, inRange, limit, type DragStart, type Field, type PictureTarget } from '../engine/picture-adjustments.ts'
import { isSaveShortcut } from './focus.ts'

const props = defineProps<{ target: PictureTarget; canvasReady: boolean }>()
const emit = defineEmits<{ announce: [message: string] }>()
const editor = useEditor()
// Two inputs can arrive before the parent renders the new paint. History changes come back through props.
const target = shallowRef(props.target)
watch(() => props.target, next => { target.value = next })
const drafts = reactive<Partial<Record<Field, string>>>({})
const failed = ref<{ field?: Field; message: string }>()
const session = useId()
let drag = 0
let firstClick: number | undefined
let start: DragStart | undefined
let preview = ''
let closed = false
onBeforeUnmount(() => { closed = true })

function value(field: Field) {
  return adjustmentValue(target.value, field)
}

function invalid(field: Field) {
  const text = drafts[field]
  return text !== undefined && (text === '' || !inRange(Number(text)))
}

function endDrag() {
  drag++
  if (preview) emit('announce', preview)
  preview = ''
}

// The first click has already fired input and change when the browser recognises a double-click.
function pressTrack(event: MouseEvent) {
  if (event.detail === 1) firstClick = drag
  else if (event.detail === 2 && firstClick !== undefined) drag = firstClick
}

function resetTrack(field: Field) {
  apply(field, 0, firstClick === undefined ? undefined : session + field + firstClick)
  endDrag()
  firstClick = undefined
}

function apply(field?: Field, amount = 0, coalesceKey?: string) {
  if (closed) return
  if (!coalesceKey) endDrag()
  failed.value = undefined
  for (const row of adjustments) if (!field || row.field === field) delete drafts[row.field]
  try {
    const { canvasReady } = props
    const result = adjustPicture(editor, target.value, field ? { canvasReady, field, value: amount, coalesceKey, start } : { canvasReady })
    if (!result) return
    start = result.start
    target.value = result.target
    if (coalesceKey) preview = result.label
    else emit('announce', result.label)
  } catch {
    failed.value = { field, message: adjustmentFailure() }
    endDrag()
  }
}

function commit(field: Field) {
  if (drafts[field] !== undefined && !invalid(field)) apply(field, Number(drafts[field]))
}

function keydown(event: KeyboardEvent, field: Field) {
  // FileControls saves when this key reaches the window, before blur.
  if (!event.isComposing && isSaveShortcut(event)) return commit(field)
  if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
  const key = event.key
  if (key === 'Escape' && drafts[field] !== undefined) {
    event.stopPropagation()
    delete drafts[field]
  } else if (key === 'Enter') commit(field)
  else {
    const direction = key === 'ArrowUp' || key === 'ArrowRight' ? 1 : key === 'ArrowDown' || key === 'ArrowLeft' ? -1 : 0
    if (!direction || invalid(field)) return
    const next = Number(drafts[field] ?? value(field)) + direction * (event.shiftKey ? 10 : 1)
    apply(field, Math.max(-limit, Math.min(limit, next)))
  }
  event.preventDefault()
}

function track(field: Field) {
  const position = 50 + value(field) / 2
  return { '--start': Math.min(50, position) + '%', '--end': Math.max(50, position) + '%' }
}
</script>

<template>
  <div class="panel-body">
    <div v-for="{ field, name } in adjustments" :key="field" class="adjustment">
      <label class="easy-field">
        {{ name }}
        <input type="number" :min="-limit" :max="limit" step="any" required :value="drafts[field] ?? value(field)"
          :aria-invalid="invalid(field)" :aria-describedby="invalid(field) || failed?.field === field ? field + '-error' : undefined"
          @input="drafts[field] = ($event.target as HTMLInputElement).value"
          @keydown="keydown($event, field)" @blur="commit(field)" @dblclick="apply(field)" />
      </label>
      <div v-if="invalid(field) || failed?.field === field" :id="field + '-error'" role="alert" class="inline-error">
        <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
        {{ invalid(field) ? 'Use a number from −100 to 100.' : failed?.message }}
      </div>
      <input type="range" :aria-label="name" :aria-describedby="failed?.field === field ? field + '-error' : undefined"
        :min="-limit" :max="limit" :value="value(field)" :style="track(field)"
        @input="apply(field, ($event.target as HTMLInputElement).valueAsNumber, session + field + drag)"
        @mousedown="pressTrack" @change="endDrag" @blur="endDrag" @pointercancel="endDrag" @keydown="keydown($event, field)" @dblclick="resetTrack(field)" />
    </div>
    <p class="panel-hint">Use −100 to 100. Arrow keys move by 1, Shift with arrows by 10. Double-click to reset one setting.</p>
  </div>
  <div class="reset">
    <div v-if="failed && !failed.field" id="reset-error" role="alert" class="inline-error">
      <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
      {{ failed.message }}
    </div>
    <button type="button" class="button-secondary" :aria-describedby="failed && !failed.field ? 'reset-error' : undefined" @click="apply()">Reset</button>
  </div>
</template>

<style scoped>
:global(.easy-selection-bar .adjust-button), :global(#adjust-picture .icon-button) { min-width: var(--touch-min); min-height: var(--touch-min); }
:global(#adjust-reason) { max-width: var(--width-dock); white-space: normal; }
:global(#adjust-picture), .adjustment { overflow-wrap: anywhere; }
.adjustment { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-1); }
/* Larger letters send the number to a line of its own before a name breaks inside a word. */
.easy-field { flex-wrap: wrap; justify-content: space-between; overflow-wrap: break-word; font-size: var(--text-dense); }
input { min-width: var(--touch-min); height: var(--touch-min); scroll-margin: var(--space-1); }
input[type="number"] {
  flex: none; width: var(--width-rail); margin-inline-start: auto; padding-inline: var(--space-1); font: inherit;
  font-variant-numeric: var(--font-numeric); text-align: right;
}
input[aria-invalid="true"] { border-color: var(--wrong); }
input[type="range"] {
  appearance: none; margin: var(--space-0); width: 100%; cursor: pointer;
  background: linear-gradient(to right, var(--muted) var(--start), var(--accent) var(--start) var(--end), var(--muted) var(--end))
    center / calc(100% - var(--icon-row)) var(--space-1) no-repeat;
}
input::-webkit-slider-thumb {
  appearance: none; box-sizing: border-box; width: var(--icon-row); height: var(--icon-row);
  border: var(--focus-ring-width) solid var(--page); border-radius: var(--radius-pill); background: var(--ink);
}
input::-moz-range-thumb {
  box-sizing: border-box; width: var(--icon-row); height: var(--icon-row);
  border: var(--focus-ring-width) solid var(--page); border-radius: var(--radius-pill); background: var(--ink);
}
.reset { flex: none; display: grid; gap: var(--space-1); padding: var(--space-1) var(--space-4) var(--space-2); background: var(--surface); }
.button-secondary { min-height: var(--height-footer); }
@media (max-width: 899px), (max-height: 499px) and (orientation: landscape) {
  input[type="number"] { font-size: var(--text-phone-input); }
  /* Of the settings' row only the zoom buttons stay, for a closer look at what changes. */
  :global(.editor-main:has(#adjust-picture) .easy-selection-bar > :not(.zoom-control)),
  :global(.editor-main:has(#adjust-picture) .easy-selection-bar:not(:has(.zoom-control))) { display: none; }
}
/* Make room for at least one field when the lower third is shorter than the controls. */
@media (max-height: 599px) and (orientation: portrait) {
  :global(#adjust-picture) { overflow-y: auto; }
  .panel-body { flex: none; overflow: visible; }
  .reset { position: sticky; bottom: var(--space-0); }
}
</style>
