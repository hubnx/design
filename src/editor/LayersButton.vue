<script setup lang="ts">
import { useTemplateRef } from 'vue'
import LayersPanel from './LayersPanel.vue'

const open = defineModel<boolean>({ default: false })
const button = useTemplateRef<HTMLButtonElement>('button')

function close() {
  open.value = false
  button.value?.focus()
}
defineExpose({ focus: () => button.value?.focus() })
</script>

<template>
  <button ref="button" type="button" class="button-secondary" :aria-expanded="open"
    aria-controls="easy-layers-panel" @click="open ? close() : open = true">Layers</button>
  <Teleport v-if="open" defer to="#left-panel">
    <LayersPanel @close="close" />
  </Teleport>
</template>
