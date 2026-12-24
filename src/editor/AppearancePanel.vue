<script setup lang="ts">
import { onMounted, onUnmounted, reactive, watch } from 'vue'
import {
  appearanceGroups, applyAppearancePrefs, loadAppearancePrefs, saveAppearancePrefs, uiSizeChoices,
} from '../styles/appearance.ts'
import { inField } from './focus.ts'
import '../pages/appearance-control.css'

const prefs = reactive(loadAppearancePrefs())
for (const name of ['theme', 'uiSize', 'contrast'] as const) {
  watch(() => prefs[name], value => {
    applyAppearancePrefs(prefs)
    void saveAppearancePrefs({ [name]: value })
  })
}

const sizeSteps: Partial<Record<string, -1 | 0 | 1>> = { Digit0: 0, Equal: 1, Minus: -1 }
function stepUiSize(delta: -1 | 0 | 1) {
  const index = uiSizeChoices.indexOf(prefs.uiSize)
  prefs.uiSize = delta === 0 ? 'standard' : uiSizeChoices[index + delta] ?? prefs.uiSize
}

function shortcut(event: KeyboardEvent) {
  if (!event.altKey || !event.shiftKey || !(event.metaKey || event.ctrlKey)) return
  // Shift and Option change the character produced by these keys.
  const step = sizeSteps[event.code]
  if (step === undefined || inField(event)) return
  event.preventDefault()
  stepUiSize(step)
}

onMounted(() => window.addEventListener('keydown', shortcut))
onUnmounted(() => window.removeEventListener('keydown', shortcut))
defineExpose({ stepUiSize })
</script>

<template>
  <div class="appearance-panel">
    <fieldset v-for="{ name, label, options } in appearanceGroups" :key="name">
      <legend>{{ label }}</legend>
      <div>
        <label v-for="(text, value) in options" :key="value">
          <input v-model="prefs[name]" type="radio" :name="name" :value="value">{{ text }}
        </label>
      </div>
    </fieldset>
    <label>
      <input v-model="prefs.contrast" type="checkbox" name="contrast" true-value="more" false-value="system">
      More contrast
    </label>
  </div>
</template>
