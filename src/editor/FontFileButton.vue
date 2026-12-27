<script setup lang="ts">
import { ref, useTemplateRef } from 'vue'
import { addUserFont, computerFontFamilies, FontStorageError, useComputerFonts, userFontFamilies } from '../engine/user-fonts.ts'
import { here } from '../place.ts'

defineProps<{ compact?: boolean }>()
const emit = defineEmits<{ added: [family: string] }>()
const input = useTemplateRef<HTMLInputElement>('input')
const canList = 'queryLocalFonts' in window && typeof window.queryLocalFonts === 'function'
const message = ref('')
const error = ref('')

async function openFile() {
  const picker = input.value
  if (!picker) return
  const file = picker.files?.[0]
  if (!file) return
  picker.value = ''
  message.value = error.value = ''
  try {
    const family = await addUserFont(file)
    message.value = `${family} is saved ${here}.`
    emit('added', family)
  } catch (cause) {
    console.error('design.font.open_failed', cause)
    error.value = cause instanceof FontStorageError
      ? cause.message : 'Can’t open this font. Try a TTF, OTF, WOFF or WOFF2 file.'
  }
}

async function listFonts() {
  message.value = error.value = ''
  try {
    await useComputerFonts()
  } catch (cause) {
    console.error('design.font.access_failed', cause)
    error.value = 'Allow access to local fonts or open a font file.'
  }
}
</script>

<template>
  <input ref="input" type="file" aria-label="Open font file" accept=".ttf,.otf,.woff,.woff2" hidden @change="openFile">
  <button type="button" class="button-secondary" @click="input?.click()">Open font file</button>
  <details v-if="!compact && userFontFamilies.length">
    <summary class="button-secondary" @keydown.space.stop>Fonts saved {{ here }} ({{ userFontFamilies.length }})</summary>
    <ul tabindex="0"><li v-for="family in userFontFamilies" :key="family">{{ family }}</li></ul>
  </details>
  <button v-if="canList && !computerFontFamilies.length" type="button" class="button-secondary" @click="listFonts">Use fonts on this computer</button>
  <details v-if="!compact && computerFontFamilies.length" open>
    <summary class="button-secondary" @keydown.space.stop>Fonts on this computer ({{ computerFontFamilies.length }})</summary>
    <ul tabindex="0"><li v-for="family in computerFontFamilies" :key="family">{{ family }}</li></ul>
  </details>
  <span v-if="message" role="status">{{ message }}</span>
  <span v-if="error" class="inline-error" role="alert">
    <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/></svg>
    {{ error }}
  </span>
</template>

<style scoped>
ul { max-height: 25dvh; overflow: auto; margin: var(--space-1); padding: var(--space-2); list-style: none; }
details, span { overflow-wrap: anywhere; }
</style>
