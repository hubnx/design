<script setup lang="ts">
import { phone } from '@hubnx/phone'
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, toRefs, useTemplateRef, watch } from 'vue'
import { supportsTransparentBackground } from '../engine/export.ts'
import { downloadDimensions, exportDesign, isRaster, keepOpenPath, useEditor, waitForFonts } from '../engine/index.ts'
import { copyExport } from './copy-export.ts'
import {
  buildDownloadFileName, downloadChoices, formats, qualityRange, saveDownloadPrefs, sizeLimits,
} from './download.ts'
import { handOver, shareFile } from './hand-over.ts'

const props = defineProps<{ commitDrafts?: () => string | undefined }>()
defineEmits<{ close: [result: string] }>()
const editor = useEditor()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const cancel = useTemplateRef<HTMLButtonElement>('cancel')
const copyButton = useTemplateRef<HTMLButtonElement>('copyButton')
// Words measured in another font than the download's would give another size.
const measured = ref(false)
onMounted(async () => {
  dialog.value!.showModal()
  try { await waitForFonts(editor) } catch { console.error('design.download.fonts_failed') }
  measured.value = true
})

// Before the size and the selection are read: ending a path selects it. Without the path, neither is the design's.
function finishPath() {
  try { keepOpenPath(editor) } catch {
    console.error('design.path.keep_failed')
    return 'The path in progress couldn’t be finished, so nothing can be downloaded yet. Close this, finish the path and try again.'
  }
}
const unfinished = props.commitDrafts?.() ?? finishPath()
const { prefs, scope, scale, transparent } = toRefs(reactive(downloadChoices(editor.state.selectedIds.size)))
const platform = phone
const primaryLabel = platform === 'android' ? 'Save' : platform === 'ios' ? 'Save or share' : 'Download'
const task = ref<'copy' | 'download' | 'share' | null>(null)
const handingOver = ref(false)
const lastAction = ref<'copy' | 'download' | 'share'>('download')
const disabled = computed(() => !!task.value || !!unfinished)
const error = ref(unfinished)
const warnings = ref<string[]>([])
const copied = ref(false)
const working = ref(false)
const slow = ref(false)
const downloadProgress = computed(() => working.value && task.value === 'download' ? (platform ? 'Saving… 0 of 1' : 'Downloading… 0 of 1') : '')
const copyLabel = computed(() => {
  if (scope.value !== 'selection' || !editor.state.selectedIds.size) return
  if (prefs.value.format === 'png') return 'Copy as PNG'
  if (prefs.value.format === 'svg') return 'Copy SVG code'
})
watch(copyLabel, label => {
  if (!label && copyButton.value && document.activeElement === copyButton.value) cancel.value?.focus()
})
watch(task, (action, _, cleanup) => {
  if (!action) return
  const announce = setTimeout(() => { working.value = true }, 300)
  const progress = setTimeout(() => { slow.value = true }, 5000)
  cleanup(() => {
    clearTimeout(announce)
    clearTimeout(progress)
    working.value = slow.value = false
  })
})
const hasQuality = computed(() => prefs.value.format === 'jpg' || prefs.value.format === 'webp')
const showBackgroundHint = computed(() => prefs.value.format === 'webp' && transparent.value)
const size = computed(() => {
  void editor.state.sceneVersion
  return measured.value ? downloadDimensions(editor, scope.value, scale.value, { format: prefs.value.format, transparent: transparent.value }) : null
})

function clearResult() {
  error.value = ''
  warnings.value = []
  copied.value = false
}

function dismiss() {
  if (handingOver.value) return
  dialog.value?.close()
  task.value = null
}

function onPhoneBack(event: Event) {
  // The Android shell closes open dialogs directly unless phone-back is prevented.
  if (handingOver.value) event.preventDefault()
}

const phoneBackDoc = globalThis.document
const listenPhoneBack = typeof phoneBackDoc?.addEventListener === 'function'
if (listenPhoneBack) phoneBackDoc.addEventListener('phone-back', onPhoneBack)
onUnmounted(() => { if (listenPhoneBack) phoneBackDoc.removeEventListener('phone-back', onPhoneBack) })

async function run(action: 'download' | 'share' | 'copy') {
  if (disabled.value || !dialog.value?.open) return
  const graph = editor.graph
  const { format, quality, limit } = prefs.value
  const fileName = buildDownloadFileName(editor.state.documentName, format, scale.value)
  const options = {
    format, quality, fileName, scope: scope.value, scale: scale.value, transparent: transparent.value,
    maxBytes: hasQuality.value && limit ? limit : undefined,
  }
  task.value = action
  lastAction.value = action
  clearResult()
  cancel.value?.focus()
  try {
    if (action === 'copy') {
      const result = await copyExport(editor, options)
      if (!dialog.value?.open) return
      error.value = result.error
      warnings.value = result.warnings
      copied.value = !result.error
      return
    }
    const result = await exportDesign(editor, options)
    if (!dialog.value?.open || editor.graph !== graph) return
    if (platform) handingOver.value = true
    const announced = action === 'share'
      ? (await shareFile(result.data, result.mimeType, fileName) ? '' : null)
      : await handOver(result.data, result.mimeType, fileName)
    if (!dialog.value?.open || editor.graph !== graph || announced === null) return
    saveDownloadPrefs({ format, quality, limit })
    warnings.value = result.warnings
    if (!warnings.value.length) dialog.value.close(announced)
  } catch (cause) {
    if (!dialog.value?.open || editor.graph !== graph) return
    error.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    task.value = null
    handingOver.value = false
    if (action === 'copy' && dialog.value?.open) {
      await nextTick()
      if (dialog.value?.open && document.activeElement === cancel.value) copyButton.value?.focus()
    }
  }
}
</script>

<template>
  <dialog ref="dialog" data-private role="dialog" aria-modal="true" aria-labelledby="download-title"
    @cancel.prevent="dismiss" @close="$emit('close', dialog!.returnValue)">
    <div class="heading">
      <h2 id="download-title">Download</h2>
      <button ref="cancel" type="button" :disabled="handingOver" @click="dismiss">{{ task === 'download' || task === 'share' ? 'Cancel' : 'Close' }}</button>
    </div>
    <form @submit.prevent="run('download')" @input="clearResult">
      <fieldset :disabled="disabled">
        <label>File type
          <select v-model="prefs.format" autofocus>
            <option v-for="(label, id) in formats" :key="id" :value="id">{{ label }}</option>
          </select>
        </label>
        <span v-if="prefs.format === 'fig'">Whole editable file</span>
        <div v-else class="choices" role="group" aria-label="Download scope">
          <label><input v-model="scope" type="radio" value="page" name="scope"> Current page</label>
          <label><input v-model="scope" type="radio" value="selection" name="scope"
            :aria-description="editor.state.selectedIds.size ? undefined : 'Select a layer in the editor first.'"
            :disabled="!editor.state.selectedIds.size"> Selection</label>
        </div>
        <span v-if="prefs.format !== 'fig' && size?.leavesOut">What lies beside the design is left out.</span>
        <label v-if="supportsTransparentBackground(prefs.format)" class="check">
          <input v-model="transparent" type="checkbox" :aria-describedby="showBackgroundHint ? 'background-hint' : undefined">
          Transparent background
        </label>
        <span v-if="showBackgroundHint" id="background-hint">Removes outer frame backgrounds, including picture fills. Layers inside stay. Without a frame, nothing changes.</span>
        <template v-if="isRaster(prefs.format)">
          <div class="heading">Scale <output v-if="size">{{ size.width }} × {{ size.height }} px</output></div>
          <div class="choices" role="group" aria-label="Scale">
            <label v-for="factor in 3" :key="factor">
              <input v-model="scale" type="radio" name="scale" :value="factor"> {{ factor }}×
            </label>
          </div>
          <template v-if="hasQuality">
            <label>Quality · {{ prefs.quality }}%
              <input v-model.number="prefs.quality" type="range" v-bind="qualityRange">
            </label>
            <div class="limit">
              <label>File size limit
                <select v-model="prefs.limit" aria-describedby="limit-hint">
                  <option v-for="option in sizeLimits" :key="option.bytes" :value="option.bytes">{{ option.label }}</option>
                </select>
              </label>
              <span id="limit-hint">Lowers quality as far as needed. PNG is always full quality.</span>
            </div>
          </template>
        </template>
      </fieldset>
      <div class="results">
        <div aria-live="polite">
          <slot />
          <span v-if="downloadProgress" class="visually-hidden">{{ downloadProgress }}</span>
          <div v-if="copied" class="copied">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
            {{ prefs.format === 'png' ? 'PNG copied.' : 'SVG code copied.' }}
          </div>
          <div v-if="error" class="download-error">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01" stroke-linecap="round"/>
            </svg>
            {{ error }}
          </div>
          <template v-if="warnings.length">{{ copied || error ? 'Export warnings' : lastAction === 'share' ? 'Shared with changes' : platform === 'android' ? 'Saved to Downloads with changes' : platform ? 'Saved with changes' : 'Downloaded with changes' }}
            <ul><li v-for="warning in warnings" :key="warning">{{ warning }}</li></ul>
          </template>
        </div>
        <progress v-if="slow" :aria-label="task === 'copy' ? 'Copying selection' : 'Preparing the file'" />
        <button v-if="copyLabel" ref="copyButton" class="button-secondary" type="button" :disabled="disabled"
          aria-live="polite" @click="run('copy')">{{ working && task === 'copy' ? 'Copying…' : copyLabel }}</button>
        <div class="actions">
          <button class="download" :disabled="disabled" :aria-description="unfinished">
            {{ downloadProgress || primaryLabel }}
          </button>
          <button v-if="platform === 'android'" type="button" class="button-secondary" :disabled="disabled"
            @click="run('share')">{{ working && task === 'share' ? 'Sharing…' : 'Share' }}</button>
        </div>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
dialog {
  width: min(24rem, 100% - 2 * var(--gutter-dialog)); box-sizing: border-box; padding: var(--space-6);
  border: 0; border-radius: var(--radius-panel); box-shadow: var(--shadow); background: var(--page);
  font-size: var(--text-control); color: var(--ink); accent-color: var(--accent); overflow-wrap: anywhere;
}
dialog::backdrop { background: #0006; }
h2 { margin: 0; font-size: var(--text-heading-dialog); font-weight: var(--weight-semibold); }
.heading { display: flex; align-items: center; justify-content: space-between; }
form, fieldset { display: grid; gap: var(--space-4); padding: 0; margin: var(--space-2) 0 0; border: 0; min-width: 0; }
label, .limit { display: grid; gap: var(--space-1); }
#limit-hint, #background-hint { color: var(--muted); }
select, button, .choices, .check, input[type=range] { min-height: var(--touch-min); }
select, .heading button, .choices { color: inherit; font: inherit; border: 0; background: var(--surface-2); border-radius: var(--radius); }
select, button { padding: 0 var(--space-4); }
.results { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-2); min-width: 0; }
.results button { width: 100%; min-height: var(--height-footer); }
.actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.actions button { flex: 1; min-height: var(--height-footer); }
progress { width: 100%; height: var(--space-1); }
.copied { color: var(--ok); }
input { margin: 0; }
.choices { display: flex; }
.choices label, .check { display: flex; gap: var(--space-2); align-items: center; }
.choices label { flex: 1; justify-content: center; border-radius: inherit; }
.choices label:has(:checked) { background: var(--selected); color: var(--accent); }
:disabled, label:has(input:disabled) { cursor: not-allowed; color: var(--muted); }
output, .download { font-variant-numeric: var(--font-numeric); }
.download-error { color: var(--wrong); }
svg { width: var(--icon-row); vertical-align: text-bottom; }
ul { padding-left: var(--space-4); }
@media (max-width: 899px), (any-pointer: coarse) {
  dialog { padding: var(--space-4); }
  .choices label { min-width: var(--touch-min); }
  select { font-size: var(--text-phone-input); }
}
</style>
