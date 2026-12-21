<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  applyFontPairingToFrame, FONT_PAIRINGS, insertFontPairing, listFontFamilies, searchFontFamilies,
  type FontFilter,
} from '../engine/font-pairings.ts'
import { useEditor, useSelectionState } from '../engine/index.ts'
import { isLocked } from '../engine/easy.ts'

defineProps<{ canvasReady: boolean }>()
const editor = useEditor()
const { selectedNode } = useSelectionState()
const filters: Record<FontFilter, string> = {
  all: 'All', 'in-file': 'In this file', popular: 'Popular', variable: 'Variable',
}
const filter = ref<FontFilter>('all')
const query = ref('')
const error = ref('')
const available = computed(() => {
  if (filter.value === 'in-file') void editor.state.sceneVersion
  return listFontFamilies(editor.graph, { filter: filter.value })
})
const fonts = computed(() => searchFontFamilies(available.value, query.value))
const unlocked = computed(() => {
  const node = selectedNode.value
  return node && !isLocked(editor, node.id) ? node : null
})
const text = computed(() => unlocked.value?.type === 'TEXT' ? unlocked.value : null)
const frame = computed(() => unlocked.value?.type === 'FRAME' ? unlocked.value : null)

function changeFont(family: string) {
  const id = text.value!.id
  editor.commitTextEdit()
  editor.updateNodeWithUndo(id, editor.layerChanges(id, { fontFamily: family }), 'Change font')
}

function edit(action: () => void) {
  error.value = ''
  try {
    action()
  } catch (cause) {
    console.error('design.easy.font_edit_failed', cause)
    error.value = 'Couldn’t change the design. Try choosing the font again.'
  }
}
</script>

<template>
  <p v-if="!canvasReady" class="panel-hint">Waiting for the canvas to start.</p>
  <label class="search">Search fonts
    <input v-model="query" type="search" class="title-field" placeholder="Font name" />
  </label>
  <div class="grid" role="group" aria-label="Filter fonts">
    <button v-for="(label, key) in filters" :key="key" type="button" class="button-secondary chip"
      :class="{ selected: filter === key }" :aria-pressed="filter === key" @click="filter = key">
      <svg v-if="filter === key" class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
      {{ label }}
    </button>
  </div>
  <p v-if="!fonts.length" class="panel-hint" role="status">
    {{ filter === 'in-file' && !query ? 'No fonts in this file yet.' : 'No matching fonts.' }}
  </p>
  <template v-else>
    <p v-if="canvasReady && !text" class="panel-hint">Select an unlocked text layer to change its font.</p>
    <div class="grid" role="group" aria-label="Font families">
      <button v-for="{ family } in fonts" :key="family" type="button" class="button-quiet family"
        :aria-pressed="text?.fontFamily === family" :disabled="!canvasReady || !text"
        @click="edit(() => changeFont(family))">{{ family }}</button>
    </div>
  </template>
  <p v-if="error" class="inline-error" role="alert">{{ error }}</p>
  <h3>Font combinations</h3>
  <div v-for="pair in FONT_PAIRINGS" :key="pair.id" class="pair">
    <button type="button" class="button-quiet insert" :disabled="!canvasReady"
      :aria-label="`Add ${pair.name}, ${pair.heading.family} and ${pair.body.family}`"
      @click="edit(() => insertFontPairing(editor, pair.id))">
      <span>{{ pair.name }}</span>
      <span class="panel-hint">{{ pair.heading.family }} + {{ pair.body.family }}</span>
    </button>
    <button v-if="frame" type="button" class="button-secondary apply" :disabled="!canvasReady"
      :aria-label="`Apply ${pair.name} to frame`"
      @click="edit(() => applyFontPairingToFrame(editor, frame!.id, pair.id))">Apply to frame</button>
  </div>
</template>

<style scoped>
.search { display: grid; gap: var(--space-1); font-weight: var(--weight-medium); }
.search input { box-sizing: border-box; width: 100%; min-width: 0; }
.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-1); }
.chip { min-height: var(--height-compact); border-radius: var(--radius-pill); }
.family, .chip { padding-inline: var(--space-1); font-size: var(--text-dense); }
.family[aria-pressed="true"]:enabled { color: var(--accent); background: var(--selected);
  box-shadow: inset 0 0 0 var(--selected-outline-width) var(--accent); }
h3 { margin: 0; padding-top: var(--space-3); border-top: var(--stroke-width) solid var(--line);
  font-size: var(--text-heading-panel); font-weight: var(--weight-semibold); line-height: var(--line-height-heading); }
.pair { display: flex; flex-wrap: wrap; gap: var(--space-1); }
.insert { flex: 1 1 var(--width-card-min); flex-direction: column; align-items: flex-start; text-align: left;
  gap: 0; padding: var(--space-1) var(--space-2); background: var(--page); }
.insert .panel-hint { font-weight: var(--weight-regular); }
.apply { flex: 0 1 var(--width-rail); padding: var(--space-1); font-size: var(--text-dense); }
@media (max-width: 899px), (max-height: 499px) and (orientation: landscape), (pointer: coarse) {
  .chip { min-height: var(--touch-min); }
}
</style>
