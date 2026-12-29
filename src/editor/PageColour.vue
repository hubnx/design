<script setup lang="ts">
import { computed, ref, useId, useTemplateRef, watch } from 'vue'
import { pageColour, setPageColour, useEditor } from '../engine/index.ts'

const editor = useEditor()
const colour = computed(() => {
  void editor.state.sceneVersion
  return pageColour(editor)
})
const hex = computed(() => colour.value?.kind === 'solid' ? colour.value.hex : '#ffffff')
const swatch = useTemplateRef<HTMLInputElement>('swatch')
const hintId = useId()
const notice = useTemplateRef<HTMLElement>('notice')
const failedHex = ref('')
watch(() => editor.state.sceneVersion, () => { failedHex.value = '' }, { flush: 'sync' })
watch(notice, element => element?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))

function apply(field?: HTMLInputElement) {
  const value = field?.value ?? failedHex.value
  try {
    setPageColour(editor, value)
  } catch (error) {
    console.error('design.page_colour.failed', error)
    if (field) field.value = hex.value
    failedHex.value = value
    return
  }
  if (!field) swatch.value?.focus()
  failedHex.value = ''
}
</script>

<template>
  <span v-if="colour?.kind === 'other'" class="selection-hint">
    Background is {{ colour.what === 'several fills' ? colour.what : `a ${colour.what}` }}
  </span>
  <template v-else-if="colour">
    <label class="page-colour easy-field">
      Background
      <input ref="swatch" type="color" aria-label="Background colour" :value="hex" :disabled="colour.locked"
        :aria-describedby="colour.locked || colour.kind === 'none' ? hintId : undefined"
        @change="apply($event.target as HTMLInputElement)" />
      <span v-if="colour.kind === 'none' || colour.locked" :id="hintId" class="selection-hint">
        <span v-if="colour.kind === 'none'">Transparent</span> <span v-if="colour.locked">Locked</span>
      </span>
    </label>
    <span v-if="failedHex" ref="notice" class="inline-error" role="alert">
      <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" />
      </svg>
      Couldn’t change the background.
      <button type="button" class="button-quiet" @click="apply()">Retry</button>
    </span>
  </template>
</template>

<style scoped>
.page-colour input { border-color: var(--line); }
.page-colour input:disabled { background: var(--surface-2); cursor: default; }
.inline-error { max-width: var(--width-dock); white-space: normal; }
</style>
