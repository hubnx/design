<script setup lang="ts">
// The editor's keys and Easy canvas taps need the editor injected, so they live one component below provideEditor.
import { onMounted, onUnmounted, ref, useTemplateRef, watch, watchEffect } from 'vue'
import { createCanvasView } from '../engine/canvas-view.ts'
import { CanvasRoot, CanvasSurface, useEditor, useEditorKeyboard } from '../engine/index.ts'
import SafeZones from './SafeZones.vue'
import { combineAsVariants } from '../engine/designer.ts'
import { endEdits } from '../engine/document-io.ts'
import { hiddenToolKeys, isLocked, layerKeys, layersOf, skipLocked } from '../engine/easy.ts'
import { pageBeside } from '../engine/pages.ts'
import { feedbackOpen } from '../pages/feedback.ts'
import { installClipboard } from './clipboard.ts'
import { installEasyInput } from './easy-input.ts'
import ZoomControl from './ZoomControl.vue'
import { focusCanvas, focusSettings, leaveField, switchFocus } from './focus.ts'
import { followKeyboard } from './keyboard.ts'
import type { EditorView } from './view.ts'
import { isPhoneViewport } from './viewport.ts'

// `layout` names the arrangement round the canvas, so its size is looked at again with each new one.
const props = defineProps<{
  dialogOpen: boolean; editable: boolean; view: EditorView; layout: string; pendingUndo: boolean
  commitHiddenDrafts: () => boolean
  editText: (id: string) => void; addText: (point: { x: number; y: number }) => void
}>()
const emit = defineEmits<{ ready: []; failed: [error: unknown]; blank: [tryAgain: (() => void) | null]; download: []; page: [id: string]; open: [file: File]; tell: [message: string] }>()
const editor = useEditor()
const stage = useTemplateRef<HTMLElement>('stage')

// The engine records a nudge only after a pause, for the layers its run began with. Whatever is pressed sooner comes after
// it: a layer picked in between would move with no Undo step, and a path opened in between keep points that Undo took back.
// These listen before the engine's own keys, and Shift only makes the next arrow of the run go further.
const presses = ['keydown', 'pointerdown']
const recordNudge = (event: Event) => { if (!/^(Arrow|Shift)/.test((event as KeyboardEvent).key ?? '')) editor.flushNudge() }
for (const press of presses) window.addEventListener(press, recordNudge, true)
onUnmounted(() => { for (const press of presses) window.removeEventListener(press, recordNudge, true) })

// The engine asks the browser for what was copied and waits, often for the person's leave. Text left in the meantime, by
// Escape or a lost canvas, got no words at all in place of its own. The browser's own paste comes at once and asks nobody.
const pasteAtOnce = (event: KeyboardEvent) => {
  const typing = (event.target as Element | null)?.matches?.('[data-canvas-text-input]')
  if (typing && event.code === 'KeyV' && (event.metaKey || event.ctrlKey)) event.stopPropagation()
}
window.addEventListener('keydown', pasteAtOnce, true)
onUnmounted(() => window.removeEventListener('keydown', pasteAtOnce, true))

const dialogOpen = () => props.dialogOpen || feedbackOpen()

useEditorKeyboard({
  active: () => !dialogOpen() && !!editor.textEditor,
  ignore(event) {
    const target = event.target as Element | null
    // Arrows nudge the artwork only from the canvas or the page itself; a focused control keeps them.
    if (event.key?.startsWith('Arrow') && target && target.tagName !== 'CANVAS' && target.tagName !== 'BODY') return true
    // They would move the layer of an open path unseen, and the path would take it back as it ends.
    if (event.key?.startsWith('Arrow') && editor.state.nodeEditState) return true
    // With nothing selected, Tab leaves the canvas, so focus is never trapped there.
    if (target?.tagName === 'A' || (event.key === 'Tab' && (target?.tagName !== 'CANVAS' || !editor.state.selectedIds.size))) return true
    // The engine listens on window in capture, before a panel or the bar can take Escape.
    if (event.key === 'Escape' && target?.closest('.easy-panel, .easy-selection-bar, #designer-properties, [data-layer-search]')) return true
    if (event.key === 'Enter' && (target?.tagName === 'SUMMARY' || target?.closest('#easy-layers-panel'))) return true
    if (target?.tagName === 'SELECT' || target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return true
    // The engine binds the arrows apart from its shortcuts, so only this holds them back from locked layers.
    return Boolean(event.key?.startsWith('Arrow')) && skipLocked(editor)
  },
  shortcuts: [
    { id: 'download', keys: 'Mod+Shift+E', run: () => emit('download') },
    // The engine disables its shortcut until the first step is recorded.
    { id: 'undo-draft', keys: 'Mod+Z', history: true, run: () => props.pendingUndo ? editor.undoAction() : false },
    // A Pencil stroke whose mouse is down is no step yet, and without one the engine's Undo and Redo keys do nothing.
    { id: 'drop-stroke', keys: ['Mod+Z', 'Mod+Shift+Z', 'Mod+Y'], run: () => editor.state.pencilState ? editor.undoAction() : false },
    { id: 'combine-variants', keys: 'Mod+Shift+K', run: () => combineAsVariants(editor) },
    // What a key does to the layer of an open path comes after the path, which would write over it. Delete is for its points.
    { id: 'leave-path', keys: layerKeys.filter(key => !/^\d$|Delete|Backspace/.test(key)), run: () => { if (editor.state.nodeEditState) editor.exitNodeEditMode(true); return false } },
    { id: 'skip-locked', keys: layerKeys, run: () => skipLocked(editor) },
    { id: 'open-layer', keys: 'Enter', run: openLayer },
    { id: 'hidden-tools', keys: hiddenToolKeys, run: () => props.view === 'easy' ? undefined : false },
    { id: 'settings', keys: ['F6', 'Shift+F6'], global: true, run: () => switchFocus(editor) },
    { id: 'page-before', keys: 'PageUp', view: true, run: () => turnPage(-1) },
    { id: 'page-after', keys: 'PageDown', view: true, run: () => turnPage(1) },
  ],
})

// The engine's Eyedropper reads only a layer's own lock, so nothing locked, or inside something locked, stays selected for it.
watchEffect(() => {
  void editor.state.sceneVersion
  if (editor.state.activeTool === 'EYEDROPPER' && skipLocked(editor)) editor.clearSelection()
})

function turnPage(step: 1 | -1) {
  const page = pageBeside(editor, step)
  if (page) emit('page', page)
}

// The engine's Enter selects every child, locked and hidden ones too, which Tab can't narrow to one.
function openLayer() {
  const { selectedIds, penState, nodeEditState, currentPageId } = editor.state
  if (penState || nodeEditState) return false
  const node = editor.getSelectedNode()
  if (node && isLocked(editor, node.id)) return
  // With a tool that draws, the next click in the text or path this opens would draw.
  if (node) editor.setTool('SELECT')
  if (props.view !== 'easy') return false
  const open = (id: string) => layersOf(editor, id).filter(child => child.visible && !isLocked(editor, child.id))
  if (selectedIds.size > 1) {
    const inside = [...selectedIds].filter(id => !isLocked(editor, id)).flatMap(open)
    if (inside.length) editor.select(inside.map(child => child.id))
    return
  }
  if (node && !node.childIds.length) return node.type === 'TEXT' || node.type === 'VECTOR' ? false : focusSettings()
  const top = open(node?.id ?? currentPageId).at(-1)
  if (top) editor.select([top.id])
}

// A browser can take the graphics away from the canvas: a phone short of memory, often while the app is out of sight, or a
// computer whose graphics driver starts again. That canvas draws nothing from then on, so a new one takes its place, and
// only the first that draws opens the design. The fourth loss within half a minute waits for the person.
const canvasKey = ref(0)
let opened = false
let lost = false
let refocus = false
let losses: number[] = []
function newCanvas() {
  // What is typed or drawn on the old one ends with it, as a step of its own, also when it began after the loss.
  try { endEdits(editor) } catch (error) { console.error('design.canvas.edit_left_open', error) }
  emit('blank', null)
  canvasKey.value++
}
function tryAgain() {
  losses = []
  refocus = true // the button goes as it is pressed
  newCanvas()
}
function replaceLost() {
  if (!lost || globalThis.document?.visibilityState === 'hidden') return
  lost = false
  if (losses.length > 3) emit('blank', tryAgain)
  else newCanvas()
}
function onLost() {
  const focused = globalThis.document?.activeElement
  refocus = Boolean(focused?.matches?.('.canvas-stage canvas, [data-canvas-text-input]'))
  const now = Date.now()
  losses = [...losses.filter(at => now - at < 30_000), now]
  lost = true
  replaceLost()
}
function onCanvasReady() {
  if (!opened) {
    opened = true
    return emit('ready')
  }
  if (refocus && document.activeElement === document.body) focusCanvas(editor)
  refocus = false
}
function onCanvasFailed(error: unknown) {
  if (!canvasKey.value) return emit('failed', error)
  console.error('design.canvas.lost', error)
  emit('blank', tryAgain)
}

const room = () => ({ width: stage.value!.clientWidth, height: stage.value!.clientHeight, margin: isPhoneViewport() ? 16 : 45 })
let canvasView: ReturnType<typeof createCanvasView> | undefined
let keyboardOpen = false
function fitRoom() {
  if (keyboardOpen && editor.state.editingTextId) canvasView?.type(room())
  else canvasView?.resize(room())
}
watch(() => [props.layout, props.view, props.editable], fitRoom, { flush: 'post' })
watch(() => [editor.state.editingTextId, editor.state.sceneVersion, editor.state.textSelectionVersion], ([id]) => { if (keyboardOpen && id) fitRoom() }, { flush: 'post' })

const stops: (() => void)[] = []
onMounted(() => {
  if (!stage.value) return
  const enabled = () => props.editable && !dialogOpen()
  const page = globalThis.document
  if (typeof page?.addEventListener === 'function') {
    page.addEventListener('visibilitychange', replaceLost)
    stops.push(() => page.removeEventListener('visibilitychange', replaceLost))
  }
  canvasView = createCanvasView(editor, room())
  if (import.meta.env.PHONE) {
    // The shell can supply the edges after mount, without resizing the window.
    const resized = new ResizeObserver(() => {
      const root = document.documentElement
      keyboardOpen = root.hasAttribute('data-keyboard-took') || root.hasAttribute('data-keyboard')
      fitRoom()
      const field = root.querySelector('.panel-body :focus')
      if (keyboardOpen) field?.scrollIntoView({ block: 'nearest' })
    })
    resized.observe(stage.value)
    stops.push(() => resized.disconnect())
  }
  const { commitHiddenDrafts } = props
  stops.push(
    followKeyboard(stage.value, open => { keyboardOpen = open; fitRoom() }),
    installEasyInput(stage.value, editor, { enabled: () => enabled() && props.view === 'easy', commitHiddenDrafts, editText: props.editText, addText: props.addText }),
    installClipboard(editor, stage.value, { enabled, commitHiddenDrafts, openDesign: file => emit('open', file), tell: message => emit('tell', message) }),
  )
})
onUnmounted(() => { for (const stop of stops) stop() })
</script>

<template>
  <div ref="stage" class="canvas-stage" @pointerdown.capture="leaveField" @webglcontextlost.capture="onLost">
    <SafeZones />
    <CanvasRoot :key="canvasKey" @ready="onCanvasReady" @failed="onCanvasFailed">
      <CanvasSurface tabindex="0" aria-label="Design canvas" aria-describedby="canvas-keys" style="width: 100%; height: 100%; display: block" />
    </CanvasRoot>
    <ZoomControl />
    <p id="canvas-keys" class="canvas-keys">Enter opens or edits a layer. Tab goes to the next. F6 goes to its settings. Esc lets go.</p>
  </div>
</template>
