<script setup lang="ts">
import { computed, nextTick, onUnmounted, onUpdated, shallowRef, useTemplateRef, watch } from 'vue'
import { ALT_TEXT_MAX_LENGTH, auditDesign, setAltText, useEditor, type SceneNode } from '../engine/index.ts'

const editor = useEditor()
const opener = useTemplateRef<HTMLButtonElement>('opener')
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const closeButton = useTemplateRef<HTMLButtonElement>('closeButton')
const props = defineProps<{ disabled?: boolean }>()
const visible = defineModel<boolean>('visible', { default: false })
const issues = shallowRef<ReturnType<typeof auditDesign>>({ pictures: [], contrast: [] })
const editing = shallowRef<{ node: SceneNode; text: string; key: string }>()
const missing = computed(() => issues.value.pictures.length - (editing.value?.text.trim() ? 1 : 0))
const count = computed(() => missing.value + issues.value.contrast.length)
let auditedGraph: typeof editor.graph
let pageId: string
let stopWatching: (() => void) | undefined
let timer: ReturnType<typeof setTimeout> | undefined

const summary = computed(() => {
  const pictures = missing.value
  const texts = issues.value.contrast.length
  const parts = []
  if (pictures) parts.push(pictures === 1 ? '1 picture needs a description' : `${pictures} pictures need a description`)
  if (texts) parts.push(texts === 1 ? '1 text is hard to read' : `${texts} texts are hard to read`)
  return parts.length ? parts.join(', ') + '.' : 'No accessibility problems found.'
})

function refresh() {
  clearTimeout(timer)
  pageId = editor.state.currentPageId
  auditedGraph = editor.graph
  const active = editing.value?.node
  issues.value = auditDesign(auditedGraph, pageId, active)
  if (active && !issues.value.pictures.some(row => row.nodeId === active.id)) editing.value = undefined
}

async function open() {
  refresh()
  stopWatching ??= watch(() => [editor.state.sceneVersion, editor.state.currentPageId], () => {
    clearTimeout(timer)
    timer = setTimeout(refresh, 1000)
  })
  visible.value = true
  await nextTick()
  dialog.value?.showModal()
}

onUpdated(() => {
  if (dialog.value?.open && !dialog.value.matches(':focus-within')) closeButton.value?.focus()
})

watch(() => props.disabled, disabled => { if (disabled) dialog.value?.close() })
onUnmounted(editor.onEditorEvent('graph:replaced', () => dialog.value?.close()))
onUnmounted(() => {
  stopWatching?.()
  clearTimeout(timer)
})

function close() {
  visible.value = false
  finish()
  opener.value!.focus()
}

function finish(event?: FocusEvent) {
  // A label can focus its checkbox before the change event.
  if ((event?.relatedTarget as HTMLInputElement | null)?.type === 'checkbox') return
  if (editing.value?.text.trim()) removePicture(editing.value.node.id)
  editing.value = undefined
}

function removePicture(id: string) {
  issues.value = { ...issues.value, pictures: issues.value.pictures.filter(row => row.nodeId !== id) }
}

function describe(id: string, description: { text: string } | { decorative: true }) {
  if (props.disabled || editor.graph !== auditedGraph) return
  if (editing.value && (editing.value.node.id !== id || 'decorative' in description)) finish()
  const key = editing.value?.key ?? crypto.randomUUID()
  const node = setAltText(editor, id, description, key)
  if (!node) return
  // Keep the field mounted across refreshes, but count and save the change immediately.
  if ('text' in description) editing.value = { node, key, text: description.text }
  else removePicture(id)
}

function displayRatio(ratio: number, required: number) {
  // Rounding mustn't make a failure appear to meet the requirement.
  const label = ratio.toFixed(1)
  if (Number(label) < required) return label
  return Number(ratio.toFixed(2)) < required ? ratio.toFixed(2) : `< ${required}`
}

async function show(id: string) {
  const node = auditedGraph.getNode(id)
  if (editor.graph !== auditedGraph || !node) return
  dialog.value!.close()
  if (pageId !== editor.state.currentPageId) await editor.switchPage(pageId)
  if (editor.graph.getNode(id) !== node) return
  editor.select([id])
  editor.zoomToSelection()
}
</script>

<template>
  <button ref="opener" :disabled="disabled" type="button" class="icon-button audit" aria-label="Accessibility check"
    :aria-description="count ? summary : undefined" title="Accessibility check" aria-haspopup="dialog" @click="open">
    <svg class="icon-toolbar" aria-hidden="true" viewBox="0 0 24 24">
      <circle cx="16" cy="4" r="1"/><path d="m18 19 1-7-6 1M5 8l3-3 5.5 3-2.36 3.5m-6.9 3a5 5 0 0 0 6.88 6M13.76 17.5a5 5 0 0 0-6.88-6"/>
    </svg>
    <span v-if="count" class="badge" aria-hidden="true">{{ count }}</span>
  </button>
  <!-- OpenPencil checks the explicit role before taking keyboard shortcuts on window. -->
  <dialog v-if="visible" ref="dialog" data-private role="dialog" aria-labelledby="audit-title" aria-describedby="audit-summary" @close="close">
    <header>
      <h2 id="audit-title">Accessibility check</h2>
      <button ref="closeButton" type="button" class="button-quiet" autofocus @click="dialog?.close()">Close</button>
    </header>
    <p id="audit-summary" role="status" :class="count ? 'warning' : 'success'">
      <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24">
        <path v-if="count" d="M21.73 18 13.73 4a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4m0 4h.01"/>
        <path v-else d="m20 6-11 11-5-5"/>
      </svg>
      {{ summary }}
    </p>
    <section v-if="issues.pictures.length">
      <h3>Pictures</h3>
      <ul>
        <li v-for="{ nodeId, nodeName } in issues.pictures" :key="nodeId">
          <div class="row">
            <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24">
              <rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>
            </svg>
            <span>{{ nodeName }}</span>
            <button class="button-secondary" :aria-label="'Show ' + nodeName" @mousedown.prevent @click="show(nodeId)">Show</button>
          </div>
          <label class="description">Description
            <input type="text" :aria-label="'Description for ' + nodeName" :maxlength="ALT_TEXT_MAX_LENGTH"
              :value="editing?.node.id === nodeId ? editing.text : ''"
              @input="describe(nodeId, { text: ($event.target as HTMLInputElement).value })"
              @keydown.enter="!$event.isComposing && closeButton?.focus()" @blur="finish">
          </label>
          <div class="row">
            <label class="check" @mousedown.prevent>
              <input type="checkbox" :aria-label="'Decorative, ' + nodeName" @change="describe(nodeId, { decorative: true })">
              Decorative
            </label>
            <output>{{ editing?.node.id === nodeId ? editing.text.length : 0 }} / {{ ALT_TEXT_MAX_LENGTH }}</output>
          </div>
        </li>
      </ul>
    </section>
    <section v-if="issues.contrast.length">
      <h3>Text contrast</h3>
      <ul>
        <li v-for="{ nodeId, nodeName, ratio, required } in issues.contrast" :key="nodeId" class="row">
          <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 18a6 6 0 0 0 0-12Z"/></svg>
          <span>{{ nodeName }}<br>{{ displayRatio(ratio, required) }} : 1, needs {{ required }} : 1</span>
          <button class="button-secondary" :aria-label="'Show ' + nodeName" @mousedown.prevent @click="show(nodeId)">Show</button>
        </li>
      </ul>
    </section>
  </dialog>
</template>

<style scoped>
svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.audit { position: relative; }
.badge, dialog { font-variant-numeric: var(--font-numeric); }
.badge, .warning { background: var(--warn-ground); color: var(--warn); }
.badge { position: absolute; top: 0; right: 0; transform: translate(20%, -20%); padding: 0 var(--space-1); border-radius: var(--radius-pill); font-size: var(--text-caption); }
dialog {
  box-sizing: border-box; width: min(var(--width-dialog-max), 100% - 2 * var(--gutter-dialog));
  max-height: calc(100dvh - 2 * var(--gutter-dialog)); overflow-wrap: anywhere; padding: var(--space-4);
  border: 0; border-radius: var(--radius-panel); background: var(--page); color: var(--ink); box-shadow: var(--shadow);
}
dialog::backdrop { background: #0006; }
header, .row, p, .check { display: flex; align-items: center; gap: var(--space-2); }
/* Larger letters send Close to a line of its own before any word breaks. */
header { flex-wrap: wrap; overflow-wrap: break-word; }
header h2 { flex: 1 1 auto; width: min-content; min-width: 0; }
header button { margin-inline-start: auto; }
h2, h3, ul { margin: 0; padding: 0; list-style: none; }
h2, h3 { font-weight: var(--weight-semibold); line-height: var(--line-height-heading); }
h2 { font-size: var(--text-heading-dialog); }
h3 { font-size: var(--text-heading-panel); }
p { margin: var(--space-3) 0 0; padding: var(--space-3); border-radius: var(--radius); }
.success { color: var(--ok); }
section { margin-top: var(--space-6); }
li { padding: var(--space-3) 0; }
li + li { border-top: var(--stroke-width) solid var(--line); }
.row span { font-size: var(--text-dense); }
.row button, output { margin-inline-start: auto; flex-shrink: 0; }
.description { display: grid; gap: var(--space-1); margin-top: var(--space-2); }
input { margin: 0; background: var(--page); border: var(--stroke-width) solid var(--edge); color: inherit; font: inherit; }
input[type=text] { min-width: 0; min-height: var(--height-control); padding: 0 var(--space-3); border-radius: var(--radius); }
.check { cursor: pointer; min-height: var(--touch-min); }
input[type=checkbox] { width: var(--icon-row); height: var(--icon-row); accent-color: var(--accent); cursor: pointer; }
@media (forced-colors: none) {
  input[type=checkbox]:not(:checked) { appearance: none; border-radius: var(--space-1); }
}
output { font-size: var(--text-caption); color: var(--muted); }
@media (max-width: 899px), (pointer: coarse) {
  input[type=text] { min-height: var(--touch-min); font-size: var(--text-phone-input); }
}
</style>
