<script setup lang="ts">
import { computed, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { availableFontFamilies, findMissingFonts, replaceMissingFont, replaceAllMissingFonts, useEditor } from '../engine/index.ts'
import { computerFontFamilies, userFontFamilies } from '../engine/user-fonts.ts'
import FontFileButton from './FontFileButton.vue'
import { focusCanvas } from './focus.ts'

const banner = useTemplateRef<HTMLElement>('banner')
const editor = useEditor()
const open = defineModel<boolean>('open')
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const opener = useTemplateRef<HTMLButtonElement>('opener')
const families = computed(() => availableFontFamilies())
type Row = { family: string; names: string[]; count: number; replacement: string }
const rows = ref<Row[]>([])
const skipped = ref(0)
const busy = ref(false)
const error = ref('')
let scan = 0

let paintedFiles = userFontFamilies.value
let paintedLocal = computerFontFamilies.value
watch([() => editor.state.currentPageId, userFontFamilies, computerFontFamilies], ([page]) => {
  if (page) void rescan()
}, { immediate: true })
const stopPage = editor.onEditorEvent('page:shown', rescan)
onUnmounted(stopPage)

async function refresh(current = ++scan) {
  // Another open or history step can finish before this design's fonts load.
  error.value = ''
  try {
    const missing = await findMissingFonts(editor.graph)
    if (current !== scan) return
    if (paintedFiles !== userFontFamilies.value || paintedLocal !== computerFontFamilies.value) {
      editor.renderer?.invalidateAllPictures()
      editor.requestRepaint()
      paintedFiles = userFontFamilies.value
      paintedLocal = computerFontFamilies.value
    }
    if (!missing.length && banner.value?.contains?.(document.activeElement)) focusCanvas(editor)
    const choices = new Map(rows.value.map(row => [row.family, row.replacement]))
    if (!missing.length && dialog.value?.open) {
      dialog.value.close()
      open.value = false
      focusCanvas(editor)
    }
    rows.value = missing.map(({ family, names, nodeIds }) => ({
      family, names, count: nodeIds.length, replacement: choices.get(family) ?? 'Inter',
    }))
  } catch {
    if (current !== scan) return
    console.error('design.font.check_failed')
    error.value = 'Couldn’t check the fonts.'
  }
}

function rescan() {
  skipped.value = 0
  busy.value = false
  return refresh()
}

const stopGraph = editor.onEditorEvent('graph:replaced', () => {
  open.value = false
  rows.value = []
  return rescan()
})
const faceFields = ['fontFamily', 'fontStyle', 'fontWeight', 'italic', 'styleRuns']
const stopHistory = editor.onEditorEvent('history:changed', (change, step) => {
  if (paintedFiles !== userFontFamilies.value || paintedLocal !== computerFontFamilies.value) return rescan()
  if (change === 'undo' || change === 'redo') return rescan()
  // A replacement refreshes its own warning. Moving a layer needn't reload the document's fonts.
  if (busy.value || !rows.value.length || (change !== 'record' && change !== 'join')) return
  if (!step) return rescan()
  for (const edit of step.changes) {
    if (edit.kind !== 'document') continue
    const { created, deleted, updated } = edit.change
    if (created.some(node => node.type === 'TEXT') || deleted.some(node => node.type === 'TEXT')) return rescan()
    if (updated.some(({ fields }) => fields && faceFields.some(key => key in fields.after))) return rescan()
  }
})
onUnmounted(() => { scan++; stopGraph(); stopHistory() })

function show() {
  dialog.value?.showModal()
  open.value = true
}

function closed() {
  open.value = false
  if (busy.value) void rescan()
  opener.value?.focus()
}

async function replace(row?: Row) {
  const current = ++scan
  const wanted = () => current === scan && !!dialog.value?.open
  busy.value = true
  error.value = ''
  try {
    const result = row
      ? await replaceMissingFont(editor, row.family, row.replacement, wanted)
      : await replaceAllMissingFonts(editor, new Map(rows.value.map(item => [item.family, item.replacement])), wanted)
    if (current !== scan) return
    skipped.value = result.skippedLocked
    await refresh(current)
  } catch {
    if (current !== scan) return
    console.error('design.font.replace_failed')
    error.value = 'Couldn’t replace the font. Try again.'
  } finally {
    if (current === scan) busy.value = false
  }
}
</script>

<template>
  <template v-if="rows.length">
    <div ref="banner" class="shell-alert warning" role="alert">
      <span class="message">
        <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18l-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4m0 4h.01" /></svg>
        {{ rows.flatMap(row => row.names.map(name => row.family + ' ' + name)).join(', ') }}. Font missing. Choose a replacement.
      </span>
      <FontFileButton compact />
      <button ref="opener" class="button-secondary" aria-haspopup="dialog" @click="show">Choose replacement</button>
    </div>
    <dialog ref="dialog" role="dialog" aria-labelledby="fonts-title" @close="closed">
      <div class="heading">
        <h2 id="fonts-title">Replace missing fonts</h2>
        <button class="button-quiet" @click="dialog?.close()">Close</button>
      </div>
      <div v-for="(row, index) in rows" :key="row.family" class="font-row">
        <label :for="'replacement-font-' + index">{{ row.family }} <span>{{ row.count }} {{ row.count === 1 ? 'layer' : 'layers' }}</span></label>
        <select :id="'replacement-font-' + index" :value="row.replacement" :disabled="busy"
          @change="row.replacement = ($event.target as HTMLSelectElement).value">
          <option v-for="family in open ? families : []" :key="family">{{ family }}</option>
        </select>
        <button class="button-secondary" :aria-label="'Replace ' + row.family" :disabled="busy" @click="replace(row)">Replace</button>
      </div>
      <div v-if="error" class="inline-error" role="alert">{{ error }}</div>
      <footer>
        <span role="status" class="warning" v-if="skipped">Skipped {{ skipped }} locked {{ skipped === 1 ? 'layer' : 'layers' }}.</span>
        <button class="button-main" :disabled="busy" @click="replace()">Replace all</button>
      </footer>
    </dialog>
  </template>
  <div v-else-if="error" class="shell-alert" role="alert">
    {{ error }} <button class="button-secondary" @click="refresh()">Retry</button>
  </div>
</template>

<style scoped>
.warning { color: var(--warn); background: var(--warn-ground); }
.shell-alert { flex-wrap: wrap; max-height: 33dvh; overflow: auto; overflow-wrap: anywhere; }
.message { flex: 1 1 var(--width-card-min); min-width: var(--space-0); }
dialog {
  box-sizing: border-box; width: min(var(--width-dialog-max), 100% - 2 * var(--gutter-dialog));
  padding: var(--space-4); border: var(--space-0); border-radius: var(--radius-panel); box-shadow: var(--shadow);
  background: var(--page); color: var(--ink); overflow-wrap: anywhere;
}
.heading, footer, .font-row { display: flex; align-items: center; gap: var(--space-2); }
.heading { justify-content: space-between; }
h2 { margin: var(--space-0); font: var(--weight-semibold) var(--text-heading-dialog)/var(--line-height-heading) var(--font-ui); }
.font-row { flex-wrap: wrap; padding: var(--space-3) var(--space-0); border-bottom: var(--stroke-width) solid var(--line); }
label, select { flex: 1 1 var(--width-size-field); min-width: var(--space-0); }
label span { display: block; font-size: var(--text-caption); color: var(--muted); font-variant-numeric: var(--font-numeric); }
select {
  min-height: var(--height-control); padding: var(--space-0) var(--space-2); color: inherit; font: inherit;
  background: var(--page); border: var(--stroke-width) solid var(--edge); border-radius: var(--radius);
}
footer { margin-top: var(--space-4); flex-wrap: wrap; }
footer button { margin-left: auto; min-height: var(--height-footer); }
footer span { padding: var(--space-2); }
@media (max-width: 559px) {
  label { flex-basis: 100%; }
}
@media (max-width: 899px), (pointer: coarse) {
  select { font-size: var(--text-phone-input); min-height: var(--touch-min); }
}
</style>
