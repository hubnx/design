<script setup lang="ts">
import { onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { useEditor } from '../engine/index.ts'
import { computerFontFamilies, missingFonts, userFontFamilies } from '../engine/user-fonts.ts'
import { focusCanvas } from './focus.ts'
import FontFileButton from './FontFileButton.vue'

const editor = useEditor()
const banner = useTemplateRef<HTMLElement>('banner')
const missing = ref<string[]>([])
const revision = ref(0)
function refresh() { revision.value++ }
const stopGraph = editor.onEditorEvent('graph:replaced', refresh)
const stopPage = editor.onEditorEvent('page:shown', refresh)
const stopEdit = editor.onEditorEvent('history:changed', refresh)
onUnmounted(() => { stopGraph(); stopPage(); stopEdit() })

// A page or history change can supersede a font check before it repaints.
let paintedFiles = userFontFamilies.value
let paintedLocal = computerFontFamilies.value
watch([revision, () => editor.state.currentPageId, userFontFamilies, computerFontFamilies], async ([, page, files, local], _, onCleanup) => {
  if (!page) { missing.value = []; return }
  let active = true
  onCleanup(() => { active = false })
  try {
    const names = await missingFonts(editor.graph, page)
    if (!active) return
    if (!names.length && banner.value?.contains(document.activeElement)) focusCanvas(editor)
    missing.value = names
    if (files !== paintedFiles || local !== paintedLocal) {
      editor.renderer?.invalidateAllPictures()
      editor.requestRepaint()
      paintedFiles = files
      paintedLocal = local
    }
  } catch (error) {
    if (active) console.error('design.font.check_failed', error)
  }
}, { immediate: true })
</script>

<template>
  <div v-if="missing.length" ref="banner" class="notice-group">
    <span class="save-notice" role="status">
      <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4m0 4h.01"/></svg>
      {{ missing.join(', ') }}. Font missing. Choose a replacement.
    </span>
    <FontFileButton compact />
  </div>
</template>

<style scoped>
.notice-group { max-height: 33dvh; overflow: auto; overflow-wrap: anywhere; padding: var(--space-2) var(--space-4); }
</style>
