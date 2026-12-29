<script setup lang="ts">
import PageColour from './PageColour.vue'
import { computed, nextTick, onUnmounted, ref, shallowRef, useId, useTemplateRef, watch } from 'vue'
import { downloadDimensions, endEdits, useEditor, useSelectionState } from '../engine/index.ts'
import { easySelection, editField, isLocked, startText, type FieldInput } from '../engine/easy.ts'
import { adjustmentFailure, pictureTarget, samePicture, type PictureTarget } from '../engine/picture-adjustments.ts'
import PictureAdjustments from './PictureAdjustments.vue'
import EasySettings from './EasySettings.vue'
import ElementsPanel from './ElementsPanel.vue'
import FontPairingsSection from './FontPairingsSection.vue'
import SelectionActions from './SelectionActions.vue'
import LayersButton from './LayersButton.vue'
import ZoomControl from './ZoomControl.vue'
import { focusCanvas } from './focus.ts'
import type { ViewController } from './view.ts'
import FontFileButton from './FontFileButton.vue'

const props = defineProps<{ canvasReady: boolean; view: ViewController; commitHiddenDrafts?: () => boolean }>()
const emit = defineEmits<{ announce: [message: string]; typing: [] }>()
const editor = useEditor()
const { selectedNode, selectedCount } = useSelectionState()
const tools = ['Elements', 'Text', 'Uploads', 'Colours'] as const
const panels = [...tools, 'Layers'] as const
type Tool = typeof panels[number]
const adjusting = shallowRef<PictureTarget>()
const adjustButton = useTemplateRef<HTMLButtonElement>('adjustButton')
const closeButton = useTemplateRef<HTMLButtonElement>('closeButton')
const layersButton = useTemplateRef<InstanceType<typeof LayersButton>>('layersButton')
const settings = computed(() => selectedNode.value && easySelection(editor, selectedNode.value.id))
const picture = computed(() => selectedCount.value === 1 && selectedNode.value?.fills.some(fill => fill.type === 'IMAGE')
  ? pictureTarget(editor, props, settings.value) : undefined)
const adjustError = ref('')
const openPanel = computed(() => adjusting.value ? 'Adjust picture' : props.view.isFolded('left') ? null : panels.find(panel => panel === props.view.panel) ?? null)
const buttons = useTemplateRef<HTMLButtonElement[]>('buttons')
const doneButton = useTemplateRef<HTMLButtonElement>('doneButton')
const editButton = useTemplateRef<HTMLButtonElement>('editButton')
type ToolAction = 'place' | 'toggle'
type BarAction = { action: 'edit'; id: string } | { action: 'commit' } | ({ action: 'replace'; id: string } & FieldInput)
type Point = { x: number; y: number }
const panelError = ref<{ action: ToolAction; point?: Point; message: string } | null>(null)
const barError = ref<{ request: BarAction; message: string } | null>(null)
const design = ref(0)
// What failed, or is under way, is about its own design: a layer of the next one can have the same id.
onUnmounted(editor.onEditorEvent('graph:replaced', () => { design.value++; panelError.value = null; barError.value = null }))

function announceError(error: { message: string } | null) { emit('announce', error?.message ?? '') }
watch(panelError, announceError)
watch(barError, announceError)

// Native fields expose both the layer name and the current text, including inside groups.
const hidden = (id: string) => editor.graph.closest(id, layer => !layer.visible)
const textLayers = computed(() => {
  void editor.state.sceneVersion
  return editor.graph.flattenTree(editor.state.currentPageId)
    .filter(({ node }) => node.type === 'TEXT' && !isLocked(editor, node.id) && !hidden(node.id))
})

// Canvas typing uses a temporary input outside the app. Give it a way
// out even in lists, where the engine normally consumes Tab for indentation.
watch(() => editor.state.editingTextId, id => {
  if (!id || typeof document === 'undefined') return
  const input = document.querySelector<HTMLTextAreaElement>('[data-canvas-text-input]')
  if (!input) return
  // The engine focuses the new field synchronously. Later focus returns to the same edit.
  const typing = () => emit('typing')
  typing()
  input.addEventListener('focus', typing)
  input.addEventListener('keydown', event => {
    if (event.isComposing || (event.key !== 'Tab' && event.key !== 'Escape')) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (event.key === 'Tab') doneButton.value?.focus()
    else runBarAction({ action: 'commit' })
  }, { capture: true })
}, { flush: 'post' })

const textToolActive = computed(() => editor.state.activeTool === 'TEXT')
const editingText = computed(() => Boolean(editor.state.editingTextId))
const selectedLocked = computed(() => selectedCount.value === 1 && Boolean(selectedNode.value) && !settings.value)
const selectedText = computed(() => (selectedCount.value === 1 && selectedNode.value?.type === 'TEXT' ? selectedNode.value : null))
const pageSize = computed(() => { void editor.state.sceneVersion; return downloadDimensions(editor, 'page', 1) })

watch([picture, design], ([next]) => {
  adjustError.value = ''
  if (adjusting.value && (!samePicture(adjusting.value, next) || next?.reason)) {
    adjusting.value = undefined
    nextTick(() => { if (typeof document !== 'undefined' && document.activeElement === document.body) focusCanvas(editor) })
  }
})

function toggleAdjustments() {
  if (adjusting.value) return closePanel()
  adjustError.value = ''
  try {
    endEdits(editor)
    const target = pictureTarget(editor, props)
    if (!target || target.reason) return
    adjusting.value = target
    nextTick(() => closeButton.value?.focus())
  } catch {
    adjustError.value = adjustmentFailure()
  }
}

function togglePanel(tool: Tool) {
  if (tool !== 'Text' && textToolActive.value) editor.setTool('SELECT')
  if (openPanel.value === tool) props.view.setFolded('left', true)
  else props.view.showPanel(tool)
  adjusting.value = undefined
  panelError.value = null
}
function closePanel() {
  if (adjusting.value) {
    adjusting.value = undefined
    nextTick(() => adjustButton.value?.focus())
    return
  }
  if (openPanel.value === 'Layers') layersButton.value?.focus()
  else buttons.value?.find(button => button.title === openPanel.value)?.focus()
  props.view.setFolded('left', true)
  panelError.value = null
}

function addText(action: ToolAction, point?: Point) {
  panelError.value = barError.value = null
  try {
    if (action === 'place') {
      // Add text owns one batch until typing ends. Autosave must neither join nor split it.
      if (props.commitHiddenDrafts?.() === false) return
      startText(editor, point)
    } else editor.setTool(textToolActive.value ? 'SELECT' : 'TEXT')
  } catch (error) {
    console.error('design.easy.text_tool_failed', error)
    // T picks the tool while its panel is folded away.
    props.view.showPanel('Text')
    panelError.value = { action, point, message: action === 'place' ? 'Couldn’t add text.' : 'Couldn’t switch to the Text tool.' }
  }
}

function closeOpenPanel() {
  if (!openPanel.value) return false
  closePanel()
  return true
}

function editText(id: string) { runBarAction({ action: 'edit', id }) }
defineExpose({ editText, addText, openPanel, closeOpenPanel })

// Save can happen before blur. Publish each input but undo the whole visit to a field.
const panelId = useId()
let fieldSession = 0
function enterField() {
  fieldSession++
  if (editingText.value) runBarAction({ action: 'commit' })
}

function replaceText(id: string, event: Event) {
  const field = event.target as HTMLTextAreaElement
  const { inputType, data } = event as InputEvent
  runBarAction({ action: 'replace', id, text: field.value, caret: field.selectionStart, inputType, insertedLength: data?.length })
}

function runBarAction(request: BarAction) {
  const { action } = request
  barError.value = null
  try {
    if (action === 'commit') {
      editor.commitTextEdit()
      nextTick(() => {
        if (typeof document !== 'undefined' && document.activeElement === document.body) (editButton.value ?? buttons.value?.[0])?.focus()
      })
    } else if (!isLocked(editor, request.id)) {
      const node = editor.graph.getNode(request.id)
      if (node?.type !== 'TEXT') return
      if (action === 'edit') {
        editor.setTool('SELECT') // Otherwise the next click with the Text tool would add another layer.
        editor.startTextEditing(request.id)
        if (editor.state.editingTextId !== node.id) {
          if (!node.textPathData) throw new Error('The text did not open')
          barError.value = { request, message: 'Text on a path needs its original font to be edited.' }
          return
        }
        // A template's words are there to be replaced, so typing does that; a click among them places the cursor instead.
        editor.textEditor?.selectAll()
        editor.requestRender()
      } else {
        // Only the canvas editor checks for the outlines it needs to redraw a path.
        if (node.textPathData || hidden(node.id)) return
        editField(editor, node, request, `text-field-${panelId}-${fieldSession}`)
      }
    }
  } catch (error) {
    console.error('design.easy.text_edit_failed', action, error)
    barError.value = { request, message: action === 'edit' ? 'Couldn’t open text for editing.' : 'Couldn’t finish text editing.' }
  }
}
</script>

<template>
  <div id="left-panel" class="easy-left">
    <nav class="easy-rail" aria-label="Tools">
      <button v-for="tool in tools" ref="buttons" :key="tool" type="button" class="rail-tool" :class="{ active: openPanel === tool }"
        :aria-pressed="openPanel === tool" :aria-controls="openPanel === tool ? `easy-${tool.toLowerCase()}-panel` : undefined" :title="tool" @click="togglePanel(tool)">
        <svg class="icon-rail" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path v-if="tool === 'Elements'" d="M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1ZM4 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1Zm17 3.5a3.5 3.5 0 1 1-7 0a3.5 3.5 0 0 1 7 0Z" />
          <path v-else-if="tool === 'Text'" d="M12 4v16M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2M9 20h6" />
          <path v-else-if="tool === 'Uploads'" d="M12 3v12m5-7l-5-5l-5 5m14 7v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <path v-else d="M11 7L6 2m12.992 10H2.041m19.104 6.38A3.34 3.34 0 0 1 20 16.5a3.3 3.3 0 0 1-1.145 1.88c-.575.46-.855 1.02-.855 1.595A2 2 0 0 0 20 22a2 2 0 0 0 2-2.025c0-.58-.285-1.13-.855-1.595M8.5 4.5l2.148-2.148a1.205 1.205 0 0 1 1.704 0l7.296 7.296a1.205 1.205 0 0 1 0 1.704l-7.592 7.592a3.615 3.615 0 0 1-5.112 0l-3.888-3.888a3.615 3.615 0 0 1 0-5.112L5.67 7.33"/>
        </svg>
        <span class="rail-caption">{{ tool }}</span>
      </button>
    </nav>
    <KeepAlive v-if="view.panel === 'Elements' && !view.isFolded('left')" :key="design">
      <ElementsPanel v-if="!adjusting" :canvas-ready="canvasReady" @close="closePanel" />
    </KeepAlive>
    <section v-if="openPanel && openPanel !== 'Layers' && openPanel !== 'Elements'" :id="adjusting ? 'adjust-picture' : `easy-${openPanel.toLowerCase()}-panel`" class="easy-panel" aria-labelledby="easy-panel-title" @keydown.esc.stop="closePanel">
      <div class="panel-header">
        <h2 id="easy-panel-title">{{ openPanel }}</h2>
        <button ref="closeButton" type="button" class="icon-button compact" :aria-label="`Close ${openPanel} panel`" title="Close" @click="closePanel">
          <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
        </button>
      </div>
      <PictureAdjustments v-if="adjusting && picture" :target="picture" :canvas-ready="canvasReady" @announce="emit('announce', $event)" />
      <div v-else-if="openPanel === 'Text'" class="panel-body">
        <button type="button" class="button-secondary panel-action" :disabled="!canvasReady"
          :aria-description="canvasReady ? undefined : 'Waiting for the canvas to start.'"
          :class="{ selected: textToolActive }" :aria-pressed="textToolActive"
          @click="addText($event.detail === 0 && !textToolActive ? 'place' : 'toggle')">
          {{ textToolActive ? 'Cancel text tool' : 'Add text' }}
        </button>
        <p class="panel-hint">{{ textToolActive ? 'Click or tap the canvas to place text.' : 'Click or tap text on the canvas to edit it.' }}</p>
        <FontFileButton />
        <label v-for="{ node } in textLayers" :key="node.id" v-memo="[node.name, node.text, node.textPathData, canvasReady]" class="text-layer">
          {{ node.name || 'Text' }}
          <template v-if="node.textPathData">
            <span class="panel-hint">{{ node.text }}</span>
            <button type="button" class="button-secondary" :disabled="!canvasReady"
              :aria-label="`Edit on canvas, ${node.name || node.text}`" @click="editText(node.id)">Edit on canvas</button>
          </template>
          <textarea v-else :disabled="!canvasReady" :value="node.text" @focus="enterField"
            @input="replaceText(node.id, $event)"></textarea>
        </label>
        <div v-if="panelError" class="inline-error">
          <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
          <span>{{ panelError.message }}</span>
          <button type="button" class="button-quiet" :disabled="!canvasReady" @click="addText(panelError.action, panelError.point)">Retry</button>
        </div>
        <FontPairingsSection :key="design" :canvas-ready="canvasReady" />
      </div>
      <div v-else class="panel-body">
        <EasySettings :key="[design, openPanel, openPanel === 'Uploads' ? editor.state.currentPageId : selectedNode?.id].join()" :mode="openPanel" :settings="settings" :canvas-ready="canvasReady" />
      </div>
    </section>
  </div>
  <div class="easy-selection-bar" role="region" aria-label="Selection" @keydown.esc.stop="focusCanvas(editor)">
    <LayersButton ref="layersButton" :model-value="openPanel === 'Layers'" @update:model-value="togglePanel('Layers')" />
    <template v-if="editingText">
      <span class="selection-label">Editing text</span>
      <button ref="doneButton" type="button" class="button-secondary" @click="runBarAction({ action: 'commit' })">Done</button>
    </template>
    <template v-else-if="selectedText">
      <span class="selection-label">{{ selectedText.name || 'Text' }}</span>
      <button v-if="settings" ref="editButton" type="button" class="button-secondary" :disabled="!canvasReady" @click="editText(selectedText.id)">Edit text</button>
    </template>
    <template v-else-if="selectedCount > 0">
      <span class="selection-label">{{ selectedCount === 1 ? (selectedNode?.name || 'Selected layer') : `${selectedCount} layers selected` }}</span>
    </template>
    <template v-else>
      <PageColour />
      <span v-if="pageSize" class="selection-dimensions">{{ pageSize.width }} × {{ pageSize.height }} px</span>
      <span v-else-if="canvasReady" class="selection-hint">Empty page</span>
    </template>
    <span v-if="selectedLocked" class="selection-hint">Locked</span>
    <EasySettings v-if="settings" :key="`${design} ${selectedNode?.id}`" mode="Selection" :settings="settings" :canvas-ready="canvasReady" />
    <template v-if="picture">
      <button ref="adjustButton" class="button-secondary adjust-button" type="button" :disabled="!!picture.reason" :aria-expanded="!!adjusting"
        :aria-describedby="picture.reason || adjustError ? 'adjust-reason' : undefined" @click="toggleAdjustments">Adjust picture</button>
      <span v-if="picture.reason || adjustError" id="adjust-reason" :class="picture.unreadable || adjustError ? 'inline-error' : 'selection-hint'" role="status">
        <svg v-if="picture.unreadable || adjustError" class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
        {{ picture.reason || adjustError }}
      </span>
    </template>
    <SelectionActions />
    <div v-if="barError" class="inline-error">
      <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
      <span>{{ barError.message }}</span>
      <button type="button" class="button-quiet" :disabled="!canvasReady" @click="runBarAction(barError.request)">Retry</button>
    </div>
    <ZoomControl v-if="view.band === 'phone'" docked />
  </div>
</template>
