<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import { useEditor } from '../engine/index.ts'
import { computerFontFamilies, missingFonts, userFontFamilies } from '../engine/user-fonts.ts'
import FontFileButton from './FontFileButton.vue'

const editor = useEditor()
const missing = ref<string[]>([])
const revision = ref(0)
function refresh() { revision.value++ }
const stopGraph = editor.onEditorEvent('graph:replaced', refresh)
const stopPage = editor.onEditorEvent('page:shown', refresh)
const stopEdit = editor.onEditorEvent('history:changed', refresh)
onUnmounted(() => { stopGraph(); stopPage(); stopEdit() })

watch([revision, userFontFamilies, computerFontFamilies], async ([, files, local], [, oldFiles, oldLocal], onCleanup) => {
  let active = true
  onCleanup(() => { active = false })
  try {
    const names = await missingFonts(editor.graph, editor.state.currentPageId)
    if (!active) return
    missing.value = names
    if (files !== oldFiles || local !== oldLocal) {
      editor.renderer?.invalidateAllPictures()
      editor.requestRepaint()
    }
  } catch (error) {
    console.error('design.font.check_failed', error)
  }
})
</script>

<template>
  <div v-if="missing.length" class="notice-group">
    <span class="save-notice" role="status">
      <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4m0 4h.01"/></svg>
      {{ missing.join(', ') }}. Font missing. Choose a replacement.
    </span>
    <FontFileButton />
  </div>
</template>

<style scoped>
.notice-group { max-height: 33dvh; overflow: auto; overflow-wrap: anywhere; padding: var(--space-2) var(--space-4); }
</style>
