<script setup lang="ts">
import { onMounted, onUnmounted, useTemplateRef } from 'vue'
import type { LayerThumbnails } from '../engine/designer.ts'

const props = defineProps<{ nodeId: string; thumbnails: LayerThumbnails }>()
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
let stop: (() => void) | undefined
onMounted(() => {
  // Twice the 32 px box, so it stays sharp on dense screens.
  stop = props.thumbnails.watch({ nodeId: props.nodeId, size: 64 }, (drawn) => {
    const target = canvas.value
    if (!target) return
    target.width = drawn?.pixels.width ?? 0
    target.height = drawn?.pixels.height ?? 0
    if (drawn) target.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(drawn.pixels.data), drawn.pixels.width), 0, 0)
  })
})
onUnmounted(() => stop?.())
</script>

<template>
  <canvas ref="canvas" class="layer-thumb" aria-hidden="true"></canvas>
</template>
