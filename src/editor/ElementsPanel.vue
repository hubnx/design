<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useEditor } from '../engine/index.ts'
import {
  FRAMES, SHAPES, iconLabel, insertElement, searchIcons,
  type CanvasPoint, type ElementRequest, type FrameKind, type ShapeKind,
} from '../engine/elements.ts'

const ELEMENT_MIME = 'application/x-hubnx-element'
const ICON_PAGE = 48

const props = defineProps<{ canvasReady: boolean }>()
const emit = defineEmits<{ close: [] }>()
const editor = useEditor()

const query = ref('')
const iconLimit = ref(ICON_PAGE)
const icons = shallowRef<string[]>([])
const iconTotal = ref(0)
const previews = shallowRef<ReadonlyMap<string, string>>(new Map())
const panelError = ref<{ request: ElementRequest; at?: CanvasPoint; message: string } | null>(null)
let dragItem: ElementRequest | null = null
let searchVersion = 0

const SHAPE_SVG: Record<ShapeKind, string> = {
  rectangle: '<rect x="3" y="5" width="18" height="14" fill="currentColor" />',
  'rounded-rectangle': '<rect x="3" y="5" width="18" height="14" rx="4" fill="currentColor" />',
  ellipse: '<circle cx="12" cy="12" r="8" fill="currentColor" />',
  triangle: '<polygon points="12,4 21,19 3,19" fill="currentColor" />',
  star: '<polygon points="12,3 14.9,8.9 21.4,9.8 16.7,14.4 17.8,20.9 12,17.8 6.2,20.9 7.3,14.4 2.6,9.8 9.1,8.9" fill="currentColor" />',
  line: '<line x1="4" y1="12" x2="20" y2="12" stroke="currentColor" stroke-width="2" stroke-linecap="round" />',
  arrow: '<path d="M4 12h15m-5-5l5 5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />',
}
const FRAME_SVG: Record<FrameKind, string> = {
  phone: '<rect x="6" y="2" width="12" height="20" rx="2.5" fill="none" stroke="currentColor" stroke-width="2" /><line x1="10" y1="18" x2="14" y2="18" stroke="currentColor" stroke-width="2" stroke-linecap="round" />',
  browser: '<rect x="2" y="4" width="20" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2" /><line x1="2" y1="9" x2="22" y2="9" stroke="currentColor" stroke-width="2" />',
  'photo-print': '<rect x="4" y="2" width="16" height="20" rx="1" fill="none" stroke="currentColor" stroke-width="2" /><rect x="7" y="5" width="10" height="11" fill="none" stroke="currentColor" stroke-width="1.5" />',
}

type Tile = { key: string; label: string; request: ElementRequest; svg: string; rawSvg?: boolean }
const words = computed(() => query.value.toLowerCase().trim().split(/[\s-]+/).filter(Boolean))
const matches = (label: string) => words.value.every((word) => label.toLowerCase().includes(word))

const sections = computed(() => {
  const shapeTiles: Tile[] = SHAPES.filter((s) => matches(s.label))
    .map((s) => ({ key: s.id, label: s.label, request: { kind: 'shape', id: s.id }, svg: SHAPE_SVG[s.id] }))
  const iconTiles: Tile[] = icons.value
    .map((id) => ({ key: id, label: iconLabel(id), request: { kind: 'icon', id }, svg: previews.value.get(id) ?? '', rawSvg: true }))
  const frameTiles: Tile[] = FRAMES.filter((f) => matches(f.label))
    .map((f) => ({ key: f.id, label: f.label, request: { kind: 'frame', id: f.id }, svg: FRAME_SVG[f.id] }))
  return [
    { id: 'shapes', title: 'Shapes', grid: 'elements-grid', tiles: shapeTiles, framed: false, more: false },
    { id: 'icons', title: 'Icons', grid: 'elements-grid', tiles: iconTiles, framed: false, more: iconTotal.value > icons.value.length },
    { id: 'frames', title: 'Frames', grid: 'frames-grid', tiles: frameTiles, framed: true, more: false },
  ].filter((section) => section.tiles.length > 0)
})

async function refreshIcons() {
  const version = ++searchVersion
  try {
    const found = await searchIcons(editor, query.value, iconLimit.value)
    if (version !== searchVersion) return
    icons.value = found.icons; iconTotal.value = found.total
    const missing = found.icons.filter((name) => !previews.value.has(name))
    if (missing.length) {
      const drawn = await editor.iconProvider.previews(missing)
      if (version === searchVersion) previews.value = new Map([...previews.value, ...drawn])
    }
  } catch (error) { console.error('design.easy.icons_search_failed', error) }
}
watch(query, () => { iconLimit.value = ICON_PAGE; void refreshIcons() }, { immediate: true })

async function place(request: ElementRequest, at?: CanvasPoint) {
  if (!props.canvasReady) return
  panelError.value = null
  try { await insertElement(editor, request, at) } catch (error) {
    console.error('design.easy.element_insert_failed', request, error)
    panelError.value = { request, at, message: 'Couldn’t add that element.' }
  }
}

function startDrag(event: DragEvent, request: ElementRequest) {
  if (!props.canvasReady) return
  dragItem = request
  if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'copy'; event.dataTransfer.setData(ELEMENT_MIME, JSON.stringify(request)) }
}

let stopDrop: (() => void) | undefined
onMounted(() => {
  const host = typeof document !== 'undefined' ? document.getElementById('canvas') : null
  if (!host) return
  const onDragOver = (event: DragEvent) => {
    if (!dragItem && !event.dataTransfer?.types?.includes(ELEMENT_MIME)) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  }
  const onDrop = (event: DragEvent) => {
    const raw = !dragItem ? event.dataTransfer?.getData(ELEMENT_MIME) : null
    const request = dragItem ?? (raw ? JSON.parse(raw) as ElementRequest : null)
    dragItem = null
    if (!request || !props.canvasReady) return
    event.preventDefault(); event.stopPropagation()
    const rect = (host.querySelector('canvas') ?? host).getBoundingClientRect()
    void place(request, editor.screenToCanvas(event.clientX - rect.left, event.clientY - rect.top))
  }
  host.addEventListener('dragover', onDragOver, true)
  host.addEventListener('drop', onDrop, true)
  stopDrop = () => { host.removeEventListener('dragover', onDragOver, true); host.removeEventListener('drop', onDrop, true) }
})
onUnmounted(() => { dragItem = null; stopDrop?.() })
</script>

<template>
  <section id="easy-elements-panel" class="easy-panel" data-picker-content aria-labelledby="easy-elements-title" @keydown.esc.stop="emit('close')">
    <div class="panel-header">
      <h2 id="easy-elements-title">Elements</h2>
      <button type="button" class="icon-button compact" aria-label="Close Elements panel" title="Close" @click="emit('close')">
        <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
      </button>
    </div>
    <div class="panel-body">
      <input :value="query" type="search" class="elements-search" aria-label="Search elements" placeholder="Search shapes, icons, frames" @input="query = ($event.target as HTMLInputElement).value" />
      <div v-if="panelError" class="inline-error" role="alert">
        <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
        <span>{{ panelError.message }}</span>
        <button type="button" class="button-quiet" @click="place(panelError.request, panelError.at)">Retry</button>
      </div>
      <section v-for="section in sections" :key="section.id" class="elements-section" :aria-label="section.title">
        <h3>{{ section.title }}</h3>
        <div :class="section.grid">
          <button v-for="tile in section.tiles" :key="tile.key" type="button" class="element-tile" :class="{ 'frame-tile': section.framed }"
            :disabled="!canvasReady" :aria-description="canvasReady ? undefined : 'Waiting for the canvas to start.'"
            :aria-label="tile.label" :title="tile.label" :draggable="canvasReady" @click="place(tile.request)"
            @dragstart="startDrag($event, tile.request)" @dragend="dragItem = null">
            <span v-if="tile.rawSvg" class="element-glyph" aria-hidden="true" v-html="tile.svg" />
            <svg v-else class="shape-glyph" aria-hidden="true" viewBox="0 0 24 24" v-html="tile.svg" />
            <span v-if="section.framed" class="frame-label">{{ tile.label }}</span>
          </button>
        </div>
        <button v-if="section.more" type="button" class="button-secondary panel-action" @click="iconLimit += ICON_PAGE; void refreshIcons()">Show more</button>
      </section>
      <p v-if="!sections.length" class="panel-hint">No elements match “{{ query.trim() }}”.</p>
    </div>
  </section>
</template>

<style scoped>
.elements-search { width: 100%; min-height: var(--height-control); padding: var(--space-0) var(--space-3); border: var(--stroke-width) solid var(--edge); border-radius: var(--radius); background: var(--page); color: var(--ink); box-sizing: border-box; font: var(--weight-regular) var(--text-control)/var(--line-height-ui) var(--font-ui); }
.elements-section { display: flex; flex-direction: column; gap: var(--space-2); }
.elements-section h3 { margin: var(--space-0); color: var(--muted); font-size: var(--text-dense); font-weight: var(--weight-semibold); }
.elements-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-2); }
.frames-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-2); }
.element-tile { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-1); min-height: var(--touch-min); padding: var(--space-2); border: var(--space-0); border-radius: var(--radius); background: var(--surface-2); color: var(--ink); cursor: pointer; font: var(--weight-regular) var(--text-caption)/var(--line-height-ui) var(--font-ui); }
.element-tile:enabled:hover { box-shadow: inset var(--space-0) var(--space-0) var(--space-0) var(--stroke-width) var(--muted); }
.element-tile:enabled:active { box-shadow: inset var(--space-0) var(--space-0) var(--space-0) var(--focus-ring-width) var(--ink); }
.element-tile:disabled { color: var(--muted); background: var(--surface-2); box-shadow: none; cursor: not-allowed; }
.shape-glyph, .element-glyph :deep(svg) { width: var(--icon-bar); height: var(--icon-bar); display: block; flex: 0 0 auto; }
.frame-tile { justify-content: space-between; text-align: center; }
.frame-label { overflow-wrap: anywhere; }
@media (max-width: 899px), (max-height: 499px) and (orientation: landscape), (pointer: coarse) {
  .elements-search { min-height: var(--touch-min); font-size: var(--text-phone-input); }
}
</style>
