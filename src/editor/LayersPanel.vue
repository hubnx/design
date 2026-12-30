<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useTemplateRef } from 'vue'
import { endEdits, listLayers, useEditor } from '../engine/index.ts'

const emit = defineEmits<{ close: [] }>()
const editor = useEditor()
const closeButton = useTemplateRef<HTMLButtonElement>('closeButton')
const list = useTemplateRef<HTMLUListElement>('list')
const rows = computed(() => {
  void editor.state.sceneVersion
  return listLayers(editor).map(row => {
    const lockPressed = row.locked || row.lockedByAncestor
    return {
      ...row,
      lockPressed,
      inheritedOnly: row.lockedByAncestor && !row.locked,
      lockLabel: `${lockPressed ? 'Unlock' : 'Lock'} ${row.name}`,
      visibilityLabel: `${row.visible ? 'Hide' : 'Show'} ${row.name}`,
    }
  })
})

onMounted(() => closeButton.value?.focus())

function focusName(index: number) {
  list.value?.children[index]?.querySelector('button')?.focus()
}

function selectLayer(id: string, { shiftKey }: MouseEvent | KeyboardEvent) {
  run(id, shiftKey ? 'extend' : 'select')
}

type Action = 'visibility' | 'lock' | 'select' | 'extend'
const failure = ref<{ id: string; action: Action } | null>(null)
onUnmounted(editor.onEditorEvent('graph:replaced', () => { failure.value = null }))

function run(id: string, action: Action, focusNameAfter?: number) {
  failure.value = null
  try {
    endEdits(editor)
    // Finishing a new, empty text removes its row.
    if (!editor.graph.getNode(id)) return closeButton.value?.focus()
    if (action === 'visibility') editor.toggleNodeVisibility(id)
    else if (action === 'lock') editor.toggleNodeLock(id)
    else editor.select([id], action === 'extend')
  } catch (error) {
    if (action === 'select' || action === 'extend') console.error('design.layers.select_failed')
    else console.error('design.layers.toggle_failed', error)
    failure.value = { id, action }
    return
  }
  if (focusNameAfter !== undefined) focusName(focusNameAfter)
}
</script>

<template>
  <section id="easy-layers-panel" class="easy-panel" aria-labelledby="layers-title" @keydown.esc.stop="emit('close')">
    <div class="panel-header">
      <h2 id="layers-title">Layers</h2>
      <button ref="closeButton" type="button" class="icon-button compact" aria-label="Close Layers panel" title="Close"
        @click="emit('close')">
        <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
      </button>
    </div>
    <div class="panel-body">
      <ul v-if="rows.length" ref="list">
        <li v-for="(row, index) in rows" :key="row.id">
          <div class="layer-row" :class="{ selected: row.selected, hidden: !row.visible }">
            <button type="button" class="button-quiet layer-name" :title="row.name" :aria-pressed="row.selected"
              :style="{ marginInlineStart: `calc(${row.depth} * var(--space-4))` }"
              @click="selectLayer(row.id, $event)"
              @keydown.shift.enter.space.stop.prevent="selectLayer(row.id, $event)"
              @keydown.up.stop.prevent="focusName(index - 1)" @keydown.down.stop.prevent="focusName(index + 1)">
              <span>{{ row.name }}</span>
              <span class="panel-hint">{{ row.kind }}</span>
            </button>
            <button type="button" class="icon-button" :aria-label="row.visibilityLabel" :title="row.visibilityLabel"
              :aria-pressed="row.visible" @click="run(row.id, 'visibility')">
              <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <g v-if="row.visible">
                  <path d="M2.062 12.348a1 1 0 0 1 0-.696a10.75 10.75 0 0 1 19.876 0a1 1 0 0 1 0 .696a10.75 10.75 0 0 1-19.876 0"/>
                  <circle cx="12" cy="12" r="3"/>
                </g>
                <g v-else>
                  <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575a1 1 0 0 1 0 .696a10.8 10.8 0 0 1-1.444 2.49m-6.41-.679a3 3 0 0 1-4.242-4.242"/>
                  <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151a1 1 0 0 1 0-.696a10.75 10.75 0 0 1 4.446-5.143M2 2l20 20"/>
                </g>
              </svg>
            </button>
            <button type="button" class="icon-button" :aria-label="row.lockLabel" :title="row.lockLabel"
              :aria-pressed="row.lockPressed" :disabled="row.inheritedOnly"
              :aria-description="row.inheritedOnly ? 'Locked by its group' : undefined"
              @click="run(row.id, 'lock', row.lockedByAncestor ? index : undefined)">
              <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/>
                <path v-if="row.lockPressed" d="M7 11V7a5 5 0 0 1 10 0v4"/>
                <path v-else d="M7 11V7a5 5 0 0 1 9.9-1"/>
              </svg>
            </button>
          </div>
          <div v-if="failure?.id === row.id" class="inline-error" role="alert">
            <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
            <span>Couldn’t change that layer.</span>
            <button type="button" class="button-quiet" :aria-label="`Retry changing ${row.name}`"
              @click="run(row.id, failure.action, index)">Retry</button>
          </div>
        </li>
      </ul>
      <div v-else class="empty">
        <h3>No layers yet</h3>
        <p class="panel-hint">Add text or a picture.</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.panel-body { padding: var(--space-1) 0; }
ul { margin: 0; padding: 0; list-style: none; }
.layer-row {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--height-footer);
  padding-inline: var(--space-2);
}
.selected {
  background: var(--selected);
  box-shadow: inset var(--focus-ring-width) 0 var(--accent), inset 0 0 0 var(--selected-outline-width) var(--accent);
}
.hidden button { color: var(--muted); }
.icon-button { flex: none; }
.layer-name {
  flex: 1;
  min-width: var(--touch-min);
  min-height: var(--touch-min);
  flex-direction: column;
  align-items: stretch;
  gap: 0;
  text-align: start;
}
.layer-name span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* A phone has no tooltip for a name that ends in "…": there it goes on in the next line. */
@media (max-width: 899px), (max-height: 499px) and (orientation: landscape) {
  .layer-name span { white-space: normal; overflow-wrap: anywhere; hyphens: auto; }
}
.panel-hint { font-weight: var(--weight-regular); }
.inline-error { padding-inline: var(--space-4); }
.empty { margin: auto; padding: var(--space-4); text-align: center; }
.empty h3 { margin: 0 0 var(--space-1); font-size: var(--text-heading-panel); font-weight: var(--weight-semibold); }
</style>
