<script setup lang="ts">
import { onMounted, onUnmounted, reactive, watch } from 'vue'
import {
  appearanceGroups, appliedAppearancePrefs, applyAppearancePrefs, saveAppearancePrefs, uiSizeChoices,
  type AppearancePrefs, type UiSizeChoice,
} from '../styles/appearance.ts'
import { inField } from './focus.ts'
import '../pages/appearance-control.css'

const props = defineProps<{ shortcutsDisabled?: boolean }>()
const emit = defineEmits<{ sizeChange: [size: UiSizeChoice]; feedbackChange: [] }>()
const prefs = reactive(appliedAppearancePrefs())
type Setting = keyof AppearancePrefs
const saving = reactive(new Set<Setting>())
const unsaved = reactive(new Set<Setting>())
// Feedback can take another line from a fitted canvas.
watch([saving, unsaved], () => emit('feedbackChange'))

function feedback(name: Setting) {
  const warning = unsaved.has(name) ? 'This change applies here. Allow storage to keep it next time.' : ''
  return saving.has(name) ? `Saving appearance… ${warning}`.trim() : warning
}

for (const name of ['theme', 'uiSize', 'contrast'] as const) {
  watch(() => prefs[name], async (value, _, onCleanup) => {
    applyAppearancePrefs(prefs)
    if (name === 'uiSize') emit('sizeChange', prefs.uiSize)

    // Only the latest write to this field can clear its warning or report a failure.
    let current = true
    const timer = setTimeout(() => saving.add(name), 300)
    function stopSaving() {
      clearTimeout(timer)
      saving.delete(name)
    }
    onCleanup(() => { current = false; stopSaving() })
    const saved = await saveAppearancePrefs({ [name]: value })
    if (!current) return
    stopSaving()
    if (saved) unsaved.delete(name)
    else unsaved.add(name)
  })
}

const sizeSteps: Partial<Record<string, -1 | 0 | 1>> = { Digit0: 0, Equal: 1, Minus: -1 }
function stepUiSize(delta: -1 | 0 | 1) {
  const index = uiSizeChoices.indexOf(prefs.uiSize)
  prefs.uiSize = delta === 0 ? 'standard' : uiSizeChoices[index + delta] ?? prefs.uiSize
}

function shortcut(event: KeyboardEvent) {
  if (props.shortcutsDisabled || !event.altKey || !event.shiftKey || !(event.metaKey || event.ctrlKey)) return
  // Shift and Option change the character produced by these keys.
  const step = sizeSteps[event.code]
  if (step === undefined || inField(event) || (event.target as Element | null)?.closest?.('dialog')) return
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
      <span role="status" :aria-label="label" :class="{ 'inline-error': unsaved.has(name) }">{{ feedback(name) }}</span>
    </fieldset>
    <div>
      <label>
        <input v-model="prefs.contrast" type="checkbox" name="contrast" true-value="more" false-value="system">
        More contrast
      </label>
      <span role="status" aria-label="More contrast" :class="{ 'inline-error': unsaved.has('contrast') }">{{ feedback('contrast') }}</span>
    </div>
  </div>
</template>
