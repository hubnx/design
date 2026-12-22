<script setup lang="ts">
import { computed, onMounted, reactive, ref, toRefs, useTemplateRef } from 'vue'
import { downloadDimensions, exportDesign, isRaster, keepOpenPath, useEditor, waitForFonts } from '../engine/index.ts'
import {
  buildDownloadFileName, downloadChoices, formats, qualityRange, saveDownloadPrefs, sizeLimits, triggerBrowserDownload,
} from './download.ts'

defineEmits<{ close: [result: string] }>()
const editor = useEditor()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const cancel = useTemplateRef<HTMLButtonElement>('cancel')
// Words measured in another font than the download's would give another size.
const measured = ref(false)
onMounted(async () => {
  dialog.value!.showModal()
  try { await waitForFonts(editor) } catch (cause) { console.error('design.download.fonts_failed', cause) }
  measured.value = true
})

// Before the size and the selection are read: ending a path selects it. Without the path, neither is the design's.
function finishPath() {
  try { keepOpenPath(editor) } catch (cause) {
    console.error('design.path.keep_failed', cause)
    return 'The path in progress couldn’t be finished, so nothing can be downloaded yet. Close this, finish the path and try again.'
  }
}
const unfinished = finishPath()
const { prefs, scope, scale, transparent } = toRefs(reactive(downloadChoices(editor.state.selectedIds.size)))
const busy = ref(false)
const error = ref(unfinished)
const warnings = ref<string[]>([])
const hasQuality = computed(() => prefs.value.format === 'jpg' || prefs.value.format === 'webp')
const size = computed(() => {
  void editor.state.sceneVersion
  return measured.value ? downloadDimensions(editor, scope.value, scale.value, { format: prefs.value.format, transparent: transparent.value }) : null
})

async function download() {
  const { format, quality, limit } = prefs.value
  const fileName = buildDownloadFileName(editor.state.documentName, format, scale.value)
  // The submit button loses focus when disabled. Leave Cancel within reach.
  cancel.value?.focus()
  busy.value = true
  error.value = ''
  warnings.value = []
  try {
    const result = await exportDesign(editor, {
      format, quality, fileName, scope: scope.value, scale: scale.value, transparent: transparent.value,
      maxBytes: hasQuality.value && limit ? limit : undefined,
    })
    if (!dialog.value?.open) return
    triggerBrowserDownload(result.data, result.mimeType, fileName)
    saveDownloadPrefs(prefs.value)
    warnings.value = result.warnings
    if (!warnings.value.length) dialog.value.close('Download started.')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <dialog ref="dialog" role="dialog" aria-modal="true" aria-labelledby="download-title"
    @cancel.prevent="dialog?.close()" @close="$emit('close', dialog!.returnValue)">
    <div class="heading">
      <h2 id="download-title">Download</h2>
      <button ref="cancel" type="button" @click="dialog?.close()">{{ busy ? 'Cancel' : 'Close' }}</button>
    </div>
    <form @submit.prevent="download" @input="error = ''; warnings = []">
      <fieldset :disabled="busy || !!unfinished">
        <label>File type
          <select v-model="prefs.format" autofocus>
            <option v-for="(label, id) in formats" :key="id" :value="id">{{ label }}</option>
          </select>
        </label>
        <span v-if="prefs.format === 'fig'">Whole editable file</span>
        <div v-else class="choices" role="group" aria-label="Download scope">
          <label><input v-model="scope" type="radio" value="page" name="scope"> Current page</label>
          <label><input v-model="scope" type="radio" value="selection" name="scope"
            :disabled="!editor.state.selectedIds.size"> Selection</label>
        </div>
        <span v-if="prefs.format !== 'fig' && size?.leavesOut">What lies beside the design is left out.</span>
        <label v-if="prefs.format === 'png' || prefs.format === 'svg'" class="check">
          <input v-model="transparent" type="checkbox"> Transparent background
        </label>
        <template v-if="isRaster(prefs.format)">
          <div class="heading">Scale <span v-if="size" class="dimensions">{{ size.width }} × {{ size.height }} px</span></div>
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
      <div>
        <div aria-live="polite">
          <slot />
          <div v-if="error" class="download-error">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01" stroke-linecap="round"/>
            </svg>
            {{ error }}
          </div>
          <template v-if="warnings.length">Downloaded with changes
            <ul><li v-for="warning in warnings" :key="warning">{{ warning }}</li></ul>
          </template>
        </div>
        <button class="download" :disabled="busy || !!unfinished">{{ busy ? 'Downloading…' : 'Download' }}</button>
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
#limit-hint { color: var(--muted); }
select, button, .choices, .check, input[type=range] { min-height: var(--height-control); }
select, .heading button, .choices { color: inherit; font: inherit; border: 0; background: var(--surface-2); border-radius: var(--radius); }
select, button { padding: 0 var(--space-4); }
button.download { width: 100%; min-height: var(--height-footer); }
input { margin: 0; }
.choices { display: flex; }
.choices label, .check { display: flex; gap: var(--space-2); align-items: center; }
.choices label { flex: 1; justify-content: center; border-radius: inherit; }
.choices label:has(:checked) { background: var(--selected); color: var(--accent); }
:disabled, label:has(input:disabled) { cursor: not-allowed; color: var(--muted); }
.dimensions { font-variant-numeric: var(--font-numeric); }
.download-error { color: var(--wrong); }
svg { width: var(--icon-row); vertical-align: text-bottom; }
ul { padding-left: var(--space-4); }
@media (max-width: 899px), (any-pointer: coarse) {
  dialog { padding: var(--space-4); }
  select, button, .choices, .check, input[type=range] { min-height: var(--touch-min); }
  .choices label { min-width: var(--touch-min); }
  select { font-size: var(--text-phone-input); }
}
</style>
