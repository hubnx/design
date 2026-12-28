<script setup lang="ts">
import { computed, defineComponent, nextTick, onUnmounted, ref, toRaw, useTemplateRef, watch } from 'vue'
import {
  BLEND_MODES, CONSTRAINT_OPTIONS, DESIGNER_TOOLS, LayerThumbnails, LayerTreeRoot, buildLayerTreeModel, visibleLayerRows, canEditNodeSize, canRegroup, combineAsVariants, leaveVariables,
  useAppearance, useComponentProperties, useConstraints, useEditorCommands, useLayerTree, useLayout, usePageList, useVariantAuthoring,
  type BlendMode, type ConstraintType, type EditorCommandId, type LayerRow, type Tool,
} from '../engine/designer.ts'
import { endEdits } from '../engine/document-io.ts'
import { isLocked } from '../engine/easy.ts'
import { downloadDimensions, useEditor, useSelectionState, type SceneNode } from '../engine/index.ts'
import { focusCanvas, focusSettings, isSaveShortcut } from './focus.ts'
import LayerThumb from './LayerThumb.vue'
import { vRove } from './rove.ts'
import { spacingFields, type Spacing, type SpacingDrafts } from './spacing-drafts.ts'
import type { ViewController } from './view.ts'
import './designer.css'

const props = defineProps<{
  leftHost: HTMLElement; toolbarHost: HTMLElement; rightHost: HTMLElement
  canvasReady: boolean; view: ViewController; spacing: SpacingDrafts
}>()
const emit = defineEmits<{ page: [id: string] }>()
const editor = useEditor()
const { selectedIds, selectedNode, selectedCount } = useSelectionState()
const { pages, currentPageId, addPage } = usePageList()
const { commands, runCommand } = useEditorCommands()
const constraints = useConstraints()
const layout = useLayout()
const appearance = useAppearance()
const thumbnails = new LayerThumbnails(editor)
onUnmounted(() => thumbnails.dispose())
const componentProps = useComponentProperties()
const variantAuthoring = useVariantAuthoring()
const propertiesButton = useTemplateRef<HTMLButtonElement>('propertiesButton')
const showPropertiesButton = useTemplateRef<HTMLButtonElement>('showPropertiesButton')
const closePropertiesButton = useTemplateRef<HTMLButtonElement>('closePropertiesButton')
const sizeErrors = ref({ width: '', height: '' })
type ErrorPlace = 'pages' | 'layers' | 'properties' | 'tools' | 'spacing'
const actionError = ref<{ at: ErrorPlace; message: string } | null>(null)
watch(() => selectedNode.value?.id, () => { sizeErrors.value = { width: '', height: '' }; actionError.value = null })

// Lucide 24x24 stroke-2 paths (ISC), kept inline so the editor never pulls the full icon JSON.
const ICONS: Partial<Record<Tool, string>> = {
  SELECT: 'M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z',
  HAND: 'M18 11V6a2 2 0 0 0-4 0m0 4V4a2 2 0 0 0-4 0v2m0 4.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15',
  SCALE: 'M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M14 15H9v-5m7-7h5v5m0-5L9 15',
  FRAME: 'M22 6H2m20 12H2M6 2v20M18 2v20',
  RECTANGLE: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z',
  PEN: 'm18 13-.654-4.736a4 4 0 0 0-2.756-3.266l-9.163-2.9a2 2 0 0 0-2.017.493l-.82.819a2 2 0 0 0-.492 2.017l2.9 9.163a4 4 0 0 0 3.266 2.756L13 18M3 3l6.586 6.586M11 9a2 2 0 1 0 0 4a2 2 0 1 0 0-4Z',
  TEXT: 'M12 4v16M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2M9 20h6',
  ELLIPSE: 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20Z',
  LINE: 'M5 12h14',
  POLYGON: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16',
  STAR: 'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z',
  SECTION: 'M5 3a2 2 0 0 0-2 2m16-2a2 2 0 0 1 2 2m0 14a2 2 0 0 1-2 2M5 21a2 2 0 0 1-2-2M9 3h1M9 21h1m4-18h1m-1 18h1M3 9v1m18-1v1M3 14v1m18-1v1',
  PENCIL: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497zM15 5l4 4',
  SPEC: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7ZM14 2v4a2 2 0 0 0 2 2h4M10 9H8m8 4H8m8 4H8',
  STICKY: 'M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8ZM15 3v4a2 2 0 0 0 2 2h4',
  SHAPE_WITH_TEXT: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 9V8h8v1m-4-1v8m-2 0h4',
  CONNECTOR: 'M6 16a3 3 0 1 0 0 6a3 3 0 1 0 0-6ZM18 2a3 3 0 1 0 0 6a3 3 0 1 0 0-6ZM9 19h4a2 2 0 0 0 2-2V7a2 2 0 0 1 0-2',
  EYEDROPPER: 'm12 9-8.414 8.414A2 2 0 0 0 3 18.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 3.828 21h1.344a2 2 0 0 0 1.414-.586L15 12M18 9l.4.4a1 1 0 1 1-3 3l-3.8-3.8a1 1 0 1 1 3-3l.4.4l3.4-3.4a1 1 0 1 1 3 3z',
}
const BOOLEANS: ReadonlyArray<readonly [EditorCommandId, string]> = [
  ['selection.booleanUnion', 'Union'], ['selection.booleanSubtract', 'Subtract'],
  ['selection.booleanIntersect', 'Intersect'], ['selection.booleanExclude', 'Exclude'],
]
const SVG = { 'aria-hidden': 'true', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const

const currentPage = computed(() => pages.value.find((p) => p.id === currentPageId.value) ?? null)
const pageSize = computed(() => { void editor.state.sceneVersion; return downloadDimensions(editor, 'page', 1) })
const editingText = computed(() => Boolean(editor.state.editingTextId))
const selectedText = computed(() => (selectedCount.value === 1 && selectedNode.value?.type === 'TEXT' ? selectedNode.value : null))
const sizeEditable = computed(() => selectedCount.value === 1 && canEditNodeSize(selectedNode.value))
const nodeSize = computed(() => { void editor.state.sceneVersion; return selectedNode.value ? { width: Math.round(selectedNode.value.width), height: Math.round(selectedNode.value.height) } : null })
const variantControls = computed(() => componentProps.controls.value.filter((c) => c.type === 'VARIANT'))
const regroups = computed(() => { void editor.state.sceneVersion; return selectedIds.value.size > 0 && canRegroup(editor) })
const canComponent = computed(() => commands['selection.createComponent'].enabled.value && regroups.value &&
  !(selectedCount.value === 1 && selectedNode.value?.type === 'COMPONENT'))
const selectionLocked = computed(() => { void editor.state.sceneVersion; return [...selectedIds.value].some((id) => isLocked(editor, id)) })
const canCombine = computed(() => commands['selection.createComponentSet'].enabled.value && regroups.value)
const hasComponentSection = computed(() => canComponent.value || canCombine.value ||
  commands['selection.createInstance'].enabled.value || variantAuthoring.active.value || variantControls.value.length > 0)
const showProperties = computed(() => props.view.effective === 'designer' && !props.view.isFolded('right'))
const isOverlay = computed(() => props.view.band === 'medium')

function runSafe(fn: () => unknown, message: string, at: ErrorPlace = 'properties') {
  actionError.value = null
  const fail = () => { console.error('design.designer.action_failed'); actionError.value = { at, message } }
  try {
    const out = fn()
    if (out instanceof Promise) out.catch(fail)
  } catch { fail() }
}
/**
 * What a field, a button or a row changes comes after what is being typed or drawn, which would go on beside it unseen and
 * write over it as it ends. A path kept that way is selected by the engine: the change stays with the layers shown here.
 */
const change = (act: () => unknown, message: string, at: ErrorPlace = 'properties') => runSafe(() => {
  const shown = (editor.state.penState || editor.state.pencilState) && [...selectedIds.value]
  endEdits(editor)
  if (shown) editor.select(shown.filter((id) => editor.graph.getNode(id)))
  return act()
}, message, at)
const invoke = (id: EditorCommandId, label: string) => change(() => runCommand(id), `Couldn’t run ${label}.`)
const kindLabel = (type: string) => type.toLowerCase().replaceAll('_', ' ')
const sentence = (value: string) => value.charAt(0) + kindLabel(value).slice(1)
const constraintVal = (v: unknown) => (typeof v === 'string' ? v : '')
function closeProperties() { props.view.setFolded('right', true); if (isOverlay.value) propertiesButton.value?.focus() }
function keepPropertiesFocus({ el }: { el: HTMLElement }) {
  if (el.matches?.(':focus-within')) void nextTick(() => {
    if (props.view.effective === 'easy') focusSettings()
    else (propertiesButton.value ?? showPropertiesButton.value)?.focus()
  })
}
function toggleProperties() {
  const opening = !showProperties.value
  props.view.toggleFold('right')
  if (opening && isOverlay.value && !pending.value) void nextTick(() => closePropertiesButton.value?.focus())
}

/** What is being typed, drawn or moved ends before another tool is taken up; the pen picked again lets its path go on. */
const pickTool = (tool: Tool) => runSafe(() => {
  if (!(tool === 'PEN' && editor.state.penState)) endEdits(editor)
  editor.setTool(tool)
}, 'Couldn’t switch tools.', 'tools')
function editText(id: string) {
  change(() => {
    editor.setTool('SELECT') // with a tool that draws, the next click in the text would draw
    editor.select([id])
    editor.startTextEditing(id)
    // The engine can decline without an error, as for lettering on a path whose font is missing.
    if (editor.state.editingTextId !== id) throw new Error('The text did not open')
  }, 'Couldn’t open text for editing.')
}
const variantChoices = new Map<string, symbol>()
/** A variant the file holds unbuilt is loaded here, where a failure can be said: the engine's control loads it and tells no one. */
function setVariant(propertyId: string, value: string) {
  const choice = Symbol(value)
  variantChoices.set(propertyId, choice)
  const tried = new Set<string>()
  change(async () => {
    const selection = editor.state.selectedIds
    for (;;) {
      // Asked again after each load: another property changed meanwhile, and the variant that fits both may be unbuilt too.
      const unbuilt = [...new Set([...selection].flatMap((id) => editor.variantsToLoad(id, propertyId, value)))].filter((id) => !tried.has(id))
      if (!unbuilt.length) return componentProps.setValue(propertyId, value)
      for (const id of unbuilt) tried.add(id)
      const loaded = await editor.loadSavedVariants(unbuilt)
      // Another choice for this property, or another selection, since then leaves this one.
      if (choice !== variantChoices.get(propertyId) || selection !== editor.state.selectedIds) return
      if (!loaded) throw new Error('The variant did not load')
    }
  }, 'Couldn’t change that variant.')
}
function newPage() {
  change(() => emit('page', editor.recordEdit({ label: 'Add page', selection: 'keep' }, () => addPage())), 'Couldn’t add a page. Try again.', 'pages')
}
const onLayer = (act: () => void, message: string) => change(act, message, 'layers')
const searchButton = useTemplateRef<HTMLButtonElement>('searchButton')
const layerName = useTemplateRef<HTMLInputElement>('layerName')
const layerList = useTemplateRef<HTMLUListElement>('layerList')
const searchOpen = ref(false)
const query = ref('')
const allLayers = 'All layers'
const layerType = ref(allLayers)
const layerTypes: Record<string, (node: LayerRow['node']) => boolean> = {
  [allLayers]: () => true,
  Text: node => node.type === 'TEXT',
  Pictures: node => !!node.image,
  Frames: node => node.type === 'FRAME',
  Components: node => ['COMPONENT', 'COMPONENT_SET', 'INSTANCE'].includes(node.type),
}
const pageLength = 50
const first = ref(0)

function clearFilters() {
  query.value = ''
  layerType.value = allLayers
}
function closeSearch() {
  searchOpen.value = false
  clearFilters()
}
function toggleSearch() {
  if (searchOpen.value) {
    closeSearch()
    searchButton.value?.focus()
  } else {
    searchOpen.value = true
    void nextTick(() => layerName.value?.focus())
  }
}
onUnmounted(editor.onEditorEvent('graph:replaced', closeSearch))
watch([currentPageId, () => props.view.isFolded('left')], closeSearch)
watch([query, layerType], () => { first.value = 0 })
watch([query, layerType, first], () => {
  if (layerList.value) layerList.value.scrollTop = 0
}, { flush: 'post' })

// Only a filter needs the descendants of closed rows. Reuse this snapshot across keystrokes.
const allRows = computed(() => {
  void editor.state.sceneVersion
  const { items, byId } = buildLayerTreeModel(editor.graph, currentPageId.value)
  return visibleLayerRows(items, new Set(byId.keys()))
})
const matches = computed(() => {
  const name = query.value.trim().toLowerCase()
  if (!searchOpen.value || (!name && layerType.value === allLayers)) return null
  const accepts = layerTypes[layerType.value]!
  return allRows.value.filter(({ node }) => accepts(node) && (!name || node.name.toLowerCase().includes(name)))
})
const total = computed(() => matches.value?.length ?? 0)
watch(total, count => { if (first.value >= count) first.value = Math.max(0, Math.ceil(count / pageLength) - 1) * pageLength })
const results = computed(() => matches.value?.slice(first.value, first.value + pageLength))
const lastPage = computed(() => first.value + pageLength >= total.value)

// The tree expands selected ancestors even while flat results replace it. Keep its disclosure state.
const KeepDisclosure = defineComponent(() => {
  const { expanded } = useLayerTree()
  watch(expanded, (next, previous) => {
    if (next.length > previous.length) expanded.value = previous
  }, { flush: 'sync' })
  return () => null
})

function selectMatch(id: string, event: MouseEvent) {
  // Finishing an empty text edit can remove the very row just pressed.
  if (!editor.graph.getNode(id)) return layerName.value?.focus()
  if (editor.state.focusedSlideId) editor.focusSlide(editor.graph.closest(id, node => node.type === 'SLIDE')?.id ?? null)
  const additive = !event.shiftKey && (event.ctrlKey || event.metaKey)
  editor.select([id], additive)
  if (!additive) editor.enterContainerOf(id)
}
function keepSearchFocus({ el }: { el: HTMLElement }) {
  if (searchOpen.value && el.matches?.(':focus-within')) layerName.value?.focus()
}

function setOpacity(raw: string) {
  const percent = Number(raw)
  if (raw === '' || !Number.isFinite(percent)) return
  const value = Math.min(Math.max(percent, 0), 100) / 100
  change(() => editor.undo.runBatch('Change opacity', () => {
    leaveVariables(editor, selectedIds.value, (path) => path === 'opacity')
    for (const id of selectedIds.value) editor.updateNodeWithUndo(id, { opacity: value }, 'Change opacity')
  }), 'Couldn’t change the opacity.', 'layers')
}
const setBlendMode = (mode: string) => change(() => appearance.setBlendMode(mode as BlendMode), 'Couldn’t change the blend mode.', 'layers')
function addText() {
  change(() => {
    const { width, height } = editor.getViewportSize()
    const { x, y } = editor.screenToCanvas(width / 2, height / 2)
    editor.setTool('SELECT')
    const id = editor.recordEdit({ label: 'Create text', selection: 'restore' }, () => {
      const created = editor.createShape('TEXT', x, y, 0, 0)
      editor.updateNodeWithUndo(created, { textAutoResize: 'WIDTH_AND_HEIGHT' }); editor.select([created]); return created
    })
    editor.startTextEditing(id)
  }, 'Couldn’t add text. Try again.', 'layers')
}
function commitSize(axis: 'width' | 'height', raw: string) {
  sizeErrors.value[axis] = ''
  if (!sizeEditable.value) return
  const parsed = Number(raw)
  if (!Number.isFinite(parsed) || parsed < 1) { sizeErrors.value[axis] = 'Enter a size of at least 1 px.'; return }
  const value = Math.round(parsed)
  change(() => {
    // Read only now: a path or words just ended can have given the layer another size, or taken it away.
    const node = selectedNode.value
    if (!node || value === Math.round(node[axis])) return
    // The engine's size field: children follow their constraints, paths scale and auto-layout sizing turns fixed.
    editor.undo.runBatch(`Resize ${axis}`, () => {
      leaveVariables(editor, [node.id], (path) => path === axis)
      layout.updateAxisSize(axis, value)
      layout.commitAxisSize(axis, value, node[axis])
    })
  }, 'Couldn’t resize the selection.')
}

const frame = computed(() => layout.isFlex.value && layout.node.value?.type === 'FRAME' ? layout.node.value : null)
const unavailable = computed(() => !props.canvasReady ? 'Waiting for the canvas to start.' :
  editor.state.hostRestrictions.readOnly ? 'This file is read-only. Open an editable copy.' : '')
const drafts = computed(() => props.spacing.forFrame(frame.value?.id))
const spacingInputs = computed(() => {
  // A blur from the old field can arrive after selection has switched to another frame with its own draft.
  const owner = drafts.value
  return spacingFields.map(([path, label]) => ({
    path, label, commit() { if (owner === drafts.value) commitSpacing(path, label) },
  }))
})
// Only the field interrupted before blur needs focus. Others may have validation errors.
const pending = computed(() => spacingFields.find(([path]) => drafts.value[path] && !drafts.value[path].error)?.[0])
const announcement = ref('')
watch(() => frame.value?.id, id => {
  announcement.value = ''
  // Undo can remove auto layout without changing the selection.
  if (!id && layout.node.value) props.spacing.clear(layout.node.value.id)
})

function tuneFrame(label: string, apply: (node: SceneNode) => void) {
  const shown = frame.value
  if (!shown) return
  change(() => {
    const node = editor.getSelectedNode()
    if (node?.id !== shown.id || node.type !== 'FRAME' || node.layoutMode !== shown.layoutMode ||
        !layout.isFlex.value || unavailable.value || isLocked(editor, node.id)) return
    try {
      editor.undo.runBatch(label, () => apply(node))
    } catch (error) {
      // The Vue binding releases its preview before calling commit, which can itself fail.
      layout.cancelPreview()
      editor.cancelNodePreviews()
      throw error
    }
    announcement.value = label
  }, 'Couldn’t change the spacing. Try again.', 'spacing')
}
function commitSpacing(path: Spacing, label: string) {
  const draft = drafts.value[path]
  if (!showProperties.value || !draft || !frame.value) return
  const { raw } = draft
  const value = Number(raw)
  if (!raw || !Number.isFinite(value) || (path !== 'itemSpacing' && value < 0)) {
    draft.error = path === 'itemSpacing' ? 'Enter a gap in pixels.' : 'Use zero or more pixels.'
    return
  }
  if (value === frame.value[path]) { delete drafts.value[path]; return }
  tuneFrame(`${label} ${value} px`, node => {
    const previous = node[path]
    if (previous === value || (path === 'itemSpacing' && node.primaryAxisAlign === 'SPACE_BETWEEN')) return
    leaveVariables(editor, [node.id], key => key === path)
    layout.updateProp(path, value)
    layout.commitProp(path, value, previous)
  })
  if (actionError.value?.at === 'spacing') {
    draft.error = actionError.value.message
    actionError.value = null
  } else delete drafts.value[path]
}
function spacingKey(event: KeyboardEvent, path: Spacing, commit: () => void) {
  // FileControls saves when this key reaches the window, before blur.
  if (!event.isComposing && isSaveShortcut(event)) return commit()
  const field = event.target as HTMLInputElement
  if (event.key === 'Escape') {
    event.stopPropagation()
    delete drafts.value[path]
    field.value = String(frame.value![path])
  }
  if (event.key === 'Enter') {
    field.blur()
    if (drafts.value[path]?.error) field.focus()
  }
}

const positions = ['Top left', 'Top center', 'Top right', 'Middle left', 'Center', 'Middle right', 'Bottom left', 'Bottom center', 'Bottom right']
const alignment = computed(() => {
  const node = frame.value
  if (!node) return []
  // The engine's columns run from start to end. The button names describe physical edges.
  const rtl = editor.graph.closest(node.id, layer => layer.layoutDirection !== 'AUTO')?.layoutDirection === 'RTL'
  const grid = layout.alignGrid.value
  return positions.map((name, index) => {
    const column = index % 3
    const rowStart = index - column
    const { primary, counter } = grid[rowStart + (rtl ? 2 - column : column)]!
    return { primary, counter, name, selected: primary === node.primaryAxisAlign && counter === node.counterAxisAlign }
  })
})
function setGapAuto(auto: boolean) {
  tuneFrame(auto ? 'Space between on' : 'Space between off', () => layout.setGapAuto(auto))
}
</script>

<template>
  <Teleport :to="toRaw(leftHost)">
    <div v-if="view.isFolded('left')" class="dock-collapsed">
      <button type="button" class="icon-button" aria-label="Show Pages and Layers" aria-expanded="false" title="Show Pages and Layers" @click="view.setFolded('left', false)">
        <svg class="icon-row" v-bind="SVG"><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M9 3v18" /></svg>
      </button>
    </div>
    <aside v-else class="designer-dock left-dock" aria-label="Pages and Layers">
      <section class="dock-section pages-section" aria-labelledby="designer-pages-title">
        <div class="panel-header">
          <h2 id="designer-pages-title">Pages</h2>
          <div class="header-actions">
            <button type="button" class="icon-button compact" aria-label="Add page" title="Add page" @click="newPage"><svg class="icon-row" v-bind="SVG"><path d="M5 12h14m-7-7v14" /></svg></button>
            <button type="button" class="icon-button compact" aria-label="Hide Pages and Layers" aria-expanded="true" title="Hide Pages and Layers" @click="view.setFolded('left', true)"><svg class="icon-row" v-bind="SVG"><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M9 3v18" /></svg></button>
          </div>
        </div>
        <div v-if="actionError?.at === 'pages'" class="inline-error" role="alert">{{ actionError.message }}</div>
        <ul v-rove class="page-list" role="list">
          <li v-for="p in pages" :key="p.id" data-rove-row>
            <button data-rove="name" type="button" class="page-row" :class="{ selected: p.id === currentPageId }" :aria-current="p.id === currentPageId ? 'page' : undefined" @click="emit('page', p.id)">
              <svg v-if="p.id === currentPageId" class="icon-row" v-bind="SVG"><path d="M20 6L9 17l-5-5" /></svg>
              <span class="truncate">{{ p.name }}</span>
            </button>
          </li>
        </ul>
      </section>
      <section class="dock-section layers-section" aria-labelledby="designer-layers-title"
        :data-layer-search="searchOpen ? '' : undefined" @keydown.esc="searchOpen && toggleSearch()">
        <div class="panel-header">
          <h2 id="designer-layers-title">Layers</h2>
          <button ref="searchButton" type="button" class="button-quiet" :aria-expanded="searchOpen" @click="toggleSearch">Search</button>
        </div>
        <div v-if="searchOpen" class="layer-filters">
          <label class="field-label">Layer name
            <input ref="layerName" class="title-field" type="text" aria-label="Layer name" autocomplete="off" spellcheck="false"
              :value="query" @input="query = ($event.target as HTMLInputElement).value">
          </label>
          <div class="filter-row">
            <label class="field-label">Type
              <select class="prop-select" aria-label="Type" :value="layerType" @keydown.space.stop @change="layerType = ($event.target as HTMLSelectElement).value">
                <option v-for="(_, kind) in layerTypes" :key="kind">{{ kind }}</option>
              </select>
            </label>
            <button type="button" class="button-secondary" @click="clearFilters(); layerName?.focus()">Clear</button>
          </div>
          <div role="status" class="panel-hint">
            <template v-if="total">{{ first + 1 }}–{{ first + results!.length }} of {{ total }}</template>
            <template v-else-if="matches && allRows.length">No matching layers. Clear the filters.</template>
          </div>
          <div v-if="total > pageLength" class="filter-row" @vue:before-unmount="keepSearchFocus">
            <button type="button" class="button-secondary" :aria-disabled="!first" :aria-description="!first ? 'Already on the first page.' : undefined"
              @click="first && (first -= pageLength)">Previous</button>
            <button type="button" class="button-secondary" :aria-disabled="lastPage" :aria-description="lastPage ? 'Already on the last page.' : undefined"
              @click="!lastPage && (first += pageLength)">Next</button>
          </div>
        </div>
        <div v-if="actionError?.at === 'layers'" class="inline-error" role="alert">
          <svg class="icon-row" v-bind="SVG"><circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/></svg>{{ actionError.message }}
        </div>
        <div v-if="selectedCount > 0" class="layer-blend">
          <select class="prop-select blend-select" aria-label="Blend mode" :disabled="selectionLocked" :aria-description="selectionLocked ? 'Layer is locked.' : undefined"
            :value="constraintVal(appearance.blendModeValue.value)" @change="setBlendMode(($event.target as HTMLSelectElement).value)">
            <option v-if="!constraintVal(appearance.blendModeValue.value)" value="" disabled>Mixed</option>
            <option v-for="mode in BLEND_MODES" :key="mode" :value="mode">{{ sentence(mode) }}</option>
          </select>
          <span class="field-box"><input class="number-input opacity-input" type="number" min="0" max="100" aria-label="Opacity" :disabled="selectionLocked"
            :value="typeof appearance.opacityPercent.value === 'number' ? appearance.opacityPercent.value : ''" placeholder="Mixed"
            @change="setOpacity(($event.target as HTMLInputElement).value)"><span class="field-unit">%</span></span>
        </div>
        <LayerTreeRoot v-slot="{ visibleRows, expanded, selectedIds, actions }">
          <KeepDisclosure v-if="results" />
          <div v-if="(results ? allRows : visibleRows).length === 0" class="empty-layers">
            <h3>No layers yet</h3><p>Add text or a picture.</p>
            <button type="button" class="button-secondary" :disabled="!canvasReady" :aria-description="canvasReady ? undefined : 'Waiting for the canvas to start.'" @click="addText">Add text</button>
          </div>
          <ul v-else ref="layerList" v-rove class="layer-list" role="list">
            <li v-for="row in results ?? visibleRows" @vue:before-unmount="keepSearchFocus" :key="row.node.id" data-rove-row class="layer-row" :class="{ selected: selectedIds.has(row.node.id), hidden: !row.node.visible }"
              :style="{ paddingInlineStart: `min(var(--indent-limit), var(--space-2) + ${results ? 0 : row.level - 1} * var(--space-3))` }">
              <button v-if="!results && row.hasChildren" data-rove="expand" type="button" class="icon-button compact" :aria-label="expanded.includes(row.node.id) ? `Collapse ${row.node.name}` : `Expand ${row.node.name}`"
                :aria-expanded="expanded.includes(row.node.id)" @click="actions.toggleExpand(row.node.id)">
                <svg class="icon-row" v-bind="SVG"><path :d="expanded.includes(row.node.id) ? 'm6 9 6 6 6-6' : 'm9 18 6-6-6-6'" /></svg>
              </button>
              <button data-rove="eye" type="button" class="icon-button compact" :aria-label="row.node.visible ? `Hide ${row.node.name}` : `Show ${row.node.name}`" :aria-pressed="!row.node.visible"
                @click="onLayer(() => editor.toggleNodeVisibility(row.node.id), 'Couldn’t show or hide that layer.')">
                <svg class="icon-row" v-bind="SVG"><path :d="row.node.visible ? 'M2.062 12.348a1 1 0 0 1 0-.696a10.75 10.75 0 0 1 19.876 0a1 1 0 0 1 0 .696a10.75 10.75 0 0 1-19.876 0M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6Z' : 'M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151a1 1 0 0 1 0-.696a10.75 10.75 0 0 1 4.446-5.143M2 2l20 20'" /></svg>
              </button>
              <LayerThumb :node-id="row.node.id" :thumbnails="thumbnails" />
              <button data-rove="name" type="button" class="layer-select" :title="row.node.name" :aria-current="selectedIds.has(row.node.id) ? 'true' : undefined"
                @click="onLayer(() => results ? selectMatch(row.node.id, $event) : actions.select(row.node.id, { additive: $event.metaKey || $event.ctrlKey, range: $event.shiftKey }), 'Couldn’t select that layer.')">
                <span class="layer-name truncate">{{ row.node.name }}</span><span class="layer-kind">{{ kindLabel(row.node.type) }}</span>
              </button>
              <svg v-if="row.node.mask" class="icon-row" v-bind="SVG" aria-hidden="false" role="img" aria-label="Mask"><circle cx="9" cy="9" r="7" /><circle cx="15" cy="15" r="7" /></svg>
              <button data-rove="lock" type="button" class="icon-button compact" :aria-label="row.node.locked ? `Unlock ${row.node.name}` : `Lock ${row.node.name}`" :aria-pressed="row.node.locked"
                @click="onLayer(() => editor.toggleNodeLock(row.node.id), 'Couldn’t lock or unlock that layer.')">
                <svg class="icon-row" v-bind="SVG"><rect width="18" height="11" x="3" y="11" rx="2" /><path :d="row.node.locked ? 'M7 11V7a5 5 0 0 1 10 0v4' : 'M7 11V7a5 5 0 0 1 9.9-1'" /></svg>
              </button>
            </li>
          </ul>
        </LayerTreeRoot>
      </section>
    </aside>
  </Teleport>

  <Teleport :to="toRaw(rightHost)">
    <div v-if="!showProperties && !isOverlay" class="dock-collapsed right-collapsed">
      <button ref="showPropertiesButton" type="button" class="icon-button" aria-label="Show Properties" aria-expanded="false" title="Show Properties" @click="view.setFolded('right', false)">
        <svg class="icon-row" v-bind="SVG"><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M15 3v18" /></svg>
      </button>
    </div>
    <aside v-if="showProperties" id="designer-properties" class="designer-dock right-dock" :class="{ overlay: isOverlay }" aria-labelledby="designer-properties-title"
      @vue:before-unmount="keepPropertiesFocus" @keydown.esc.stop="isOverlay ? closeProperties() : focusCanvas(editor)">
      <div class="panel-header">
        <h2 id="designer-properties-title">Properties</h2>
        <button ref="closePropertiesButton" type="button" class="icon-button compact" :aria-label="isOverlay ? 'Close Properties' : 'Hide Properties'" :title="isOverlay ? 'Close' : 'Hide Properties'" @click="closeProperties">
          <svg class="icon-row" v-bind="SVG"><path d="M18 6L6 18M6 6l12 12" /></svg>
        </button>
      </div>
      <div class="panel-body">
        <div v-if="actionError?.at === 'properties'" class="inline-error" role="alert">{{ actionError.message }}</div>
        <div v-if="selectedCount === 0" class="prop-group">
          <h3 class="prop-heading">Page</h3>
          <div class="prop-summary">{{ currentPage?.name || 'Page' }}</div>
          <div class="selection-dimensions">{{ pageSize ? `${pageSize.width} × ${pageSize.height} px` : 'Empty page' }}</div>
        </div>
        <template v-else>
          <div class="prop-group">
            <h3 class="prop-heading">Selection</h3>
            <div class="prop-summary">{{ selectedCount === 1 ? (selectedNode?.name || 'Layer') : `${selectedCount} layers selected` }}</div>
            <div v-if="selectedCount === 1 && selectedNode" class="layer-kind">{{ kindLabel(selectedNode.type) }}</div>
            <p v-if="selectionLocked" class="prop-locked">{{ selectedCount === 1 ? 'Locked. Unlock it in Layers to change it.' : 'Some of these are locked. Unlock them in Layers to change them.' }}</p>
          </div>
          <fieldset class="prop-fields" :disabled="selectionLocked">
          <div v-if="sizeEditable && nodeSize" class="prop-group">
            <h3 class="prop-heading">Size</h3>
            <div class="size-grid">
              <label v-for="axis in (['width', 'height'] as const)" :key="axis" class="field-label">{{ axis === 'width' ? 'Width' : 'Height' }}
                <span class="field-box"><input :key="`${selectedNode?.id}:${axis}`" class="number-input" type="number" min="1" :value="nodeSize[axis]"
                  :aria-invalid="Boolean(sizeErrors[axis])" :aria-describedby="sizeErrors[axis] ? `${axis}-error` : undefined"
                  @keydown.esc="($event.target as HTMLInputElement).value = String(nodeSize[axis])"
                  @change="commitSize(axis, ($event.target as HTMLInputElement).value)"><span class="field-unit">px</span></span>
              </label>
            </div>
            <template v-for="axis in (['width', 'height'] as const)" :key="axis">
              <p v-if="sizeErrors[axis]" :id="`${axis}-error`" class="inline-error" role="alert">{{ axis === 'width' ? 'Width' : 'Height' }}: {{ sizeErrors[axis] }}</p>
            </template>
          </div>
          <div v-if="editingText || selectedText" class="prop-group">
            <h3 class="prop-heading">Text</h3>
            <button v-if="editingText" type="button" class="button-secondary panel-action" @click="runSafe(() => editor.commitTextEdit(), 'Couldn’t finish text editing.')">Done</button>
            <button v-else-if="selectedText" type="button" class="button-secondary panel-action" @click="editText(selectedText!.id)">Edit text</button>
          </div>
          <div class="prop-group">
            <h3 class="prop-heading">Auto layout</h3>
            <button type="button" class="button-secondary panel-action" :disabled="!commands['selection.wrapInAutoLayout'].enabled.value || !regroups"
              :aria-description="regroups ? undefined : 'Select layers side by side, outside an instance.'"
              @click="invoke('selection.wrapInAutoLayout', 'Wrap in auto layout')">Wrap in auto layout</button>
            <fieldset v-if="frame" :key="frame.id" class="prop-fields flex-controls" :disabled="!!unavailable">
              <span v-if="unavailable" class="panel-hint">{{ unavailable }}</span>
              <span class="visually-hidden" role="status">{{ announcement }}</span>
              <span id="flow-label" class="prop-heading">Direction</span>
              <div v-rove class="flow-choice" role="group" aria-labelledby="flow-label">
                <button v-for="mode in (['HORIZONTAL', 'VERTICAL'] as const)" :key="mode" data-rove="mode" type="button"
                  class="choice-segment" :class="{ selected: frame.layoutMode === mode }" :aria-pressed="frame.layoutMode === mode"
                  @click="frame.layoutMode !== mode && tuneFrame('Direction ' + sentence(mode), node => editor.setLayoutMode(node.id, mode))">
                  <svg v-if="frame.layoutMode === mode" class="icon-row" v-bind="SVG"><path d="M20 6L9 17l-5-5" /></svg>{{ sentence(mode) }}
                </button>
              </div>
              <button type="button" class="button-secondary" :class="{ selected: layout.gapAuto.value }"
                :aria-pressed="layout.gapAuto.value" @click="setGapAuto(!layout.gapAuto.value)">
                <svg v-if="layout.gapAuto.value" class="icon-row" v-bind="SVG"><path d="M20 6L9 17l-5-5" /></svg>Space between
              </button>
              <span v-if="layout.gapAuto.value" id="gap-hint" class="panel-hint">Choose an alignment or turn off Space between to set a gap.</span>
              <div class="size-grid">
                <div v-for="{ path, label, commit } in spacingInputs" :key="path" class="field-label">
                  <label :for="path">{{ label }}</label>
                  <span class="field-box">
                    <input :id="path" class="number-input" type="number" step="any" :min="path === 'itemSpacing' ? undefined : 0"
                      :aria-label="label" :value="drafts[path]?.raw ?? frame[path]" :disabled="path === 'itemSpacing' && layout.gapAuto.value"
                      :aria-invalid="!!drafts[path]?.error" :aria-describedby="drafts[path]?.error ? path + '-error' : path === 'itemSpacing' && layout.gapAuto.value ? 'gap-hint' : undefined"
                      @vue:mounted="pending === path && $event.el.focus()"
                      @input="drafts[path] = { raw: ($event.target as HTMLInputElement).value }" @keydown="spacingKey($event, path, commit)" @blur="commit">
                    <span class="field-unit">px</span>
                  </span>
                  <span v-if="drafts[path]?.error" :id="path + '-error'" class="inline-error" role="alert">
                    <svg class="icon-row" v-bind="SVG"><circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/></svg>{{ drafts[path].error }}
                  </span>
                </div>
              </div>
              <span id="align-label" class="prop-heading">Alignment</span>
              <span v-if="['BASELINE', 'STRETCH'].includes(frame.counterAxisAlign)">{{ sentence(frame.counterAxisAlign) }}</span>
              <div v-rove role="group" aria-labelledby="align-label" class="alignment-grid">
                <div v-for="start in [0, 3, 6]" :key="start" data-rove-row>
                  <button v-for="(cell, column) in alignment.slice(start, start + 3)" :key="cell.name" :data-rove="column"
                    type="button" class="choice-segment" :class="{ selected: cell.selected }" :aria-pressed="cell.selected"
                    :aria-label="cell.name" :title="cell.name"
                    @click="!cell.selected && tuneFrame('Alignment ' + cell.name, () => layout.setAlignment(cell.primary, cell.counter))">
                    <svg class="icon-row" v-bind="SVG"><path v-if="cell.selected" d="M20 6L9 17l-5-5"/><circle v-else cx="12" cy="12" r="3"/></svg>
                  </button>
                </div>
              </div>
              <span v-if="actionError?.at === 'spacing'" class="inline-error" role="alert">
                <svg class="icon-row" v-bind="SVG"><circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/></svg>{{ actionError.message }}
              </span>
            </fieldset>
          </div>
          <div v-if="constraints.active.value" class="prop-group">
            <h3 class="prop-heading">Constraints</h3>
            <label v-for="axis in (['horizontal', 'vertical'] as const)" :key="axis" class="field-label">{{ axis === 'horizontal' ? 'Horizontal' : 'Vertical' }}
              <select class="prop-select" :value="constraintVal(constraints[axis].value)" @change="change(() => constraints.setAxis(axis, ($event.target as HTMLSelectElement).value as ConstraintType), 'Couldn’t change that constraint.')">
                <option v-if="!constraintVal(constraints[axis].value)" value="" disabled>Mixed</option>
                <option v-for="o in CONSTRAINT_OPTIONS[axis]" :key="o.value" :value="o.value">{{ o.label }}</option>
              </select>
            </label>
          </div>
          <div v-if="hasComponentSection" class="prop-group">
            <h3 class="prop-heading">Components</h3>
            <button v-if="canComponent" type="button" class="button-secondary panel-action" @click="invoke('selection.createComponent', 'Create component')">Create component</button>
            <button v-if="canCombine" type="button" class="button-secondary panel-action" @click="change(() => combineAsVariants(editor), 'Couldn’t combine these as variants.')">Combine as variants</button>
            <button v-if="commands['selection.createInstance'].enabled.value" type="button" class="button-secondary panel-action" @click="invoke('selection.createInstance', 'Create instance')">Create instance</button>
            <button v-if="variantAuthoring.active.value" type="button" class="button-secondary panel-action" @click="change(() => variantAuthoring.addVariant(), 'Couldn’t add a variant.')">Add variant</button>
            <label v-for="control in variantControls" :key="control.id" class="field-label">{{ control.name }}
              <select class="prop-select" :value="typeof control.value === 'string' ? control.value : ''" @change="setVariant(control.id, ($event.target as HTMLSelectElement).value)">
                <option v-if="typeof control.value !== 'string'" value="" disabled>Mixed</option>
                <option v-for="opt in control.options" :key="opt.value" :value="opt.value" :disabled="opt.disabled">{{ opt.label }}</option>
              </select>
            </label>
          </div>
          <div v-if="commands['selection.booleanUnion'].enabled.value && regroups" class="prop-group">
            <h3 class="prop-heading">Boolean operations</h3>
            <div class="boolean-grid">
              <button v-for="[id, label] in BOOLEANS" :key="id" type="button" class="button-secondary" @click="invoke(id, label)">{{ label }}</button>
            </div>
          </div>
          </fieldset>
        </template>
      </div>
    </aside>
  </Teleport>

  <Teleport :to="toRaw(toolbarHost)">
    <div v-rove class="designer-toolbar" role="toolbar" aria-label="Designer tools">
      <div class="designer-tools-scroll">
        <button v-for="tool in DESIGNER_TOOLS" :key="tool.key" data-rove="tool" type="button" class="designer-tool" :class="{ active: editor.state.activeTool === tool.key }"
          :aria-pressed="editor.state.activeTool === tool.key" :title="tool.shortcut ? `${tool.label} (${tool.shortcut})` : tool.label" @click="pickTool(tool.key)">
          <svg class="icon-toolbar" v-bind="SVG"><path :d="ICONS[tool.key]" /></svg>
          <span class="rail-caption">{{ tool.label }}</span>
        </button>
      </div>
      <div v-if="actionError?.at === 'tools'" class="inline-error" role="alert">{{ actionError.message }}</div>
      <button v-if="isOverlay" ref="propertiesButton" data-rove="tool" type="button" class="button-secondary properties-pin" :class="{ selected: showProperties }"
        :aria-expanded="showProperties" aria-controls="designer-properties" @click="toggleProperties">Properties</button>
    </div>
  </Teleport>
</template>
