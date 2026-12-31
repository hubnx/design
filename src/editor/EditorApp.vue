<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { openFeedback } from '@hubnx/web-parts/feedback-dialog'
import { Feedback } from '../pages/feedback.ts'
import '../pages/feedback.css'
import { endEdits, guardEdits } from '../engine/document-io.ts'
import { createDesignEditor, loadTemplateIntoGraph, provideEditor } from '../engine/index.ts'
import { openPage, showHistoryPages } from '../engine/pages.ts'
import { createPendingFileStore } from '../pending-file.ts'
import type { UiSizeChoice } from '../styles/appearance.ts'
import { thisPlace } from '../place.ts'
import { getTemplate } from '../templates/catalogue.ts'
import DownloadDialog from '../download/DownloadDialog.vue'
import { ANDROID_SAVED_NOTICE } from '../download/hand-over.ts'
import ClearingNotice from '../storage/ClearingNotice.vue'
import FileControls from '../storage/FileControls.vue'
import { createAutosaveController } from '../storage/autosave.ts'
import AccessibilityCheck from './AccessibilityCheck.vue'
import AppearancePanel from './AppearancePanel.vue'
import DesignerControls from './DesignerControls.vue'
import EasyControls from './EasyControls.vue'
import EditorCanvas from './EditorCanvas.vue'
import FindReplace from './FindReplace.vue'
import MemoryMeter from './MemoryMeter.vue'
import MissingFonts from './MissingFonts.vue'
import { parseEditorLaunch } from './route.ts'
import { useSpacingDrafts } from './spacing-drafts.ts'
import { createViewController } from './view.ts'
import KeyboardShortcuts from './KeyboardShortcuts.vue'
import './easy.css'

const launch = parseEditorLaunch()
const { editor, graph, page } = createDesignEditor()
provideEditor(editor)

const initialTemplate = launch.kind === 'template' ? getTemplate(launch.template) : undefined
const initialTitle = launch.kind === 'job' ? launch.job.title : initialTemplate?.title ?? 'Untitled'
const initialJob = launch.kind === 'job' ? launch.job.slug : initialTemplate?.job ?? null
const view = createViewController()
const spacing = useSpacingDrafts(editor, view)
const storage = createAutosaveController(editor, { initialTitle, initialJob, drafts: spacing })
// Neither view shows the other's controls, so nothing begun in one goes on in the other.
watch(() => view.effective, (next) => {
  try { endEdits(editor) } catch (error) { console.error('design.view.edit_left_open', error) }
  if (next === 'easy') editor.setTool('SELECT')
})
const easyControls = useTemplateRef<InstanceType<typeof EasyControls>>('easyControls')
const designerLeft = useTemplateRef<HTMLElement>('designerLeft')
const designerToolbar = useTemplateRef<HTMLElement>('designerToolbar')
const designerRight = useTemplateRef<HTMLElement>('designerRight')
const editText = (id: string) => easyControls.value?.editText(id)
const addText = (point: { x: number; y: number }) => easyControls.value?.addText('place', point)
const appearanceButton = useTemplateRef<HTMLButtonElement>('appearanceButton')
const appearanceClose = useTemplateRef<HTMLButtonElement>('appearanceClose')
const appearanceMounted = ref(false)
const appearanceOpen = ref(false)
const appearanceFocused = ref(false)
const uiSize = ref<UiSizeChoice>()
const feedbackVersion = ref(0)
const layout = computed(() => [
  view.width, view.height, easyControls.value?.openPanel, view.isFolded('left'), view.isFolded('right'),
  appearanceOpen.value, uiSize.value, feedbackVersion.value,
].join())

// On phones Appearance takes the place of Done. Give it back without moving focus off the typing field.
function showDone() {
  if (view.band !== 'phone') return
  appearanceOpen.value = false
  appearanceFocused.value = false
}

// Enlarging the controls can wrap the focused choice onto a row below the scroll area.
watch(uiSize, () => {
  if (appearanceFocused.value) document.activeElement?.scrollIntoView({ block: 'nearest' })
}, { flush: 'post' })

async function toggleAppearance() {
  // Keep the live choices even if this device wouldn't store them.
  appearanceMounted.value = true
  appearanceOpen.value = !appearanceOpen.value
  if (!appearanceOpen.value) appearanceFocused.value = false
  await nextTick()
  const target = appearanceOpen.value ? appearanceClose : appearanceButton
  target.value?.focus()
}

const canvasReady = ref(false)
const editable = computed(() => canvasReady.value && storage.state.phase === 'ready')
const auditOpen = ref(false)
const downloadOpen = ref(false)
const fontsOpen = ref(false)
const dialogOpen = computed(() => downloadOpen.value || fontsOpen.value || auditOpen.value)
const downloadButton = useTemplateRef<HTMLButtonElement>('downloadButton')
// Vue batches a synchronous clear and retry. Replace just the message so the
// existing live region sees a new child even when its text hasn't changed.
function liveMessage(message: string) { return { message, key: Symbol() } }
const announcement = ref(liveMessage(''))
const savedNotice = ref('')
const dismissSavedButton = useTemplateRef<HTMLButtonElement>('dismissSavedButton')
function announce(message: string) {
  announcement.value = liveMessage(message)
  // Android shows no confirmation of its own when saving to Downloads, so show it visibly too.
  if (message === ANDROID_SAVED_NOTICE) savedNotice.value = message
}
function dismissSavedNotice() {
  const active = globalThis.document?.activeElement
  const returning = Boolean(active && active === dismissSavedButton.value)
  savedNotice.value = ''
  if (returning) nextTick(() => downloadButton.value?.focus())
}

function openDownload() {
  announce('')
  savedNotice.value = ''
  downloadOpen.value = editable.value
}

async function closeDownload(result: string) {
  downloadOpen.value = false
  await nextTick()
  // showModal normally restores the opener, including for the keyboard shortcut.
  if (document.activeElement === document.body) downloadButton.value?.focus()
  announce(result)
}

// The dialog is about the design it was opened on, so it goes, with a download still under way, once another starts to open.
watch(editable, ready => { if (!ready) downloadOpen.value = fontsOpen.value = false })
const failure = ref<{ message: string; retry?: () => void; choose?: boolean } | null>(null)
const stayed = ref<'' | 'logo' | 'back'>('')
let leaving = false
let unmounted = false
watch(() => storage.state.status, status => { if (status === 'saved') stayed.value = '' })
/** The logo and Android Back save first: neither asks before leaving. What can't be saved keeps the person
 * here and says so; pressed again, the control leaves as usual. */
async function goToStart(event: Event, via: 'logo' | 'back' = 'logo') {
  const is = (...statuses: string[]) => statuses.includes(storage.state.status)
  const keys = event as Partial<MouseEvent>
  if (keys.metaKey || keys.ctrlKey || keys.shiftKey || keys.altKey || stayed.value) return
  if (is('idle', 'saved') && !storage.pendingPreview()) return
  event.preventDefault()
  if (leaving) return
  leaving = true
  try {
    // An edit made meanwhile is in the next save. A path that can't be finished stays unsaved after each.
    let saves = 0
    do {
      if (!is('saved')) await storage.saveNow()
      // The start page shows the design with its picture, which is stored after it. That is never worth a long wait.
      if (is('saved')) await Promise.race([storage.pendingPreview(), new Promise(done => setTimeout(done, 1000))])
    } while (is('unsaved', 'saving') && ++saves < 3)
    if (unmounted) return
    if (is('saved')) window.location.assign('/')
    else stayed.value = via
  } finally {
    leaving = false
  }
}
// The report form lies outside the editor, and the engine takes a selected guide away on any Delete or Backspace that window hears.
const keepGuide = (event: Event) => { if (/^(Delete|Backspace)$/.test((event as KeyboardEvent).code)) event.stopPropagation() }
function writeFeedback() {
  openFeedback(Feedback)
  document.querySelector('.feedback-popup[open]')?.addEventListener('keydown', keepGuide)
}
// A file opened after a failed start leaves that failure behind.
const activeFailure = computed<typeof failure.value>(() => storage.state.phase !== 'failed' ? null : failure.value ?? (storage.state.loadError
  ? { message: storage.state.loadError, retry: launch.kind === 'document' ? () => openSaved(launch.id) : undefined }
  : null))
const undoButton = useTemplateRef<HTMLButtonElement>('undoButton')
const redoButton = useTemplateRef<HTMLButtonElement>('redoButton')
const historyError = ref<{ action: 'undo' | 'redo'; message: string; key: symbol } | null>(null)

// OpenPencil records typing on Done or a history step. Undo can keep the same edit open.
function editedText() {
  const id = editor.state.editingTextId
  return id ? editor.graph.getNode(id)?.text : undefined
}
function readHistory() {
  return {
    text: editedText(),
    canUndo: editor.undo.canUndo, canRedo: editor.undo.canRedo,
    undo: editor.undo.peekUndo()?.label, redo: editor.undo.peekRedo()?.label,
  }
}
const history = ref(readHistory())
function syncHistory() { history.value = readHistory() }
watch(() => editor.state.editingTextId, syncHistory, { flush: 'sync' })
const pendingText = computed(() => {
  if (!editor.state.editingTextId) return false
  void editor.state.sceneVersion
  return editedText() !== history.value.text
})
const pendingStep = computed(() => spacing.hiddenStep.value ?? (pendingText.value ? 'Edit text' : undefined))
const canUndo = computed(() => !!pendingStep.value || history.value.canUndo)
const canRedo = computed(() => !pendingStep.value && history.value.canRedo)
const undoStep = computed(() => pendingStep.value ?? history.value.undo)

/** Set while the canvas can't draw, though the design is safe: brings a new one. */
const tryCanvasAgain = ref<(() => void) | null>(null)
const missedPage = ref('')
async function showPage(id: string) {
  missedPage.value = ''
  try { await openPage(editor, id) } catch (error) {
    console.error('design.page.show_failed', error)
    missedPage.value = id
  }
}

const cannotAdd = ref('')

function hasOpenOverlay() {
  if (downloadOpen.value || fontsOpen.value || auditOpen.value) return true
  const doc = globalThis.document
  if (!doc || typeof doc.querySelectorAll !== 'function') return false
  return [...doc.querySelectorAll('dialog, [popover]')].some(el =>
    (el as HTMLDialogElement).open || (typeof (el as HTMLElement).hidePopover === 'function' && el.matches?.(':popover-open')))
}

function onPhoneBack(event: Event) {
  if (event.defaultPrevented || hasOpenOverlay()) return
  if (view.band === 'phone' && easyControls.value?.closeOpenPanel()) {
    event.preventDefault()
    return
  }
  void goToStart(event, 'back')
}

const phoneBackDoc = globalThis.document
const listenPhoneBack = typeof phoneBackDoc?.addEventListener === 'function'
if (listenPhoneBack) phoneBackDoc.addEventListener('phone-back', onPhoneBack)

const onHistoryEvent = () => { historyError.value = null; syncHistory() }
const stops = [
  () => { if (listenPhoneBack) phoneBackDoc.removeEventListener('phone-back', onPhoneBack) },
  showHistoryPages(editor, action => {
    const error = spacing.commitAll('hidden')
    if (error) historyError.value = { action, ...liveMessage(error) }
    return !error
  }),
  guardEdits(editor, storage.commitHiddenDrafts),
  editor.onEditorEvent('history:changed', onHistoryEvent),
  editor.onEditorEvent('edit:discarded', syncHistory),
  editor.onEditorEvent('graph:replaced', () => { missedPage.value = ''; cannotAdd.value = ''; savedNotice.value = ''; onHistoryEvent() }),
]
onUnmounted(() => { unmounted = true; view.dispose(); storage.dispose(); for (const stop of stops) stop(); editor.dispose() })

const undoHint = computed(() => (canUndo.value ? (undoStep.value ? `Undo ${undoStep.value}` : 'Undo') : 'Nothing to undo'))
const redoHint = computed(() => (canRedo.value ? (history.value.redo ? `Redo ${history.value.redo}` : 'Redo') : 'Nothing to redo'))

function runHistory(action: 'undo' | 'redo') {
  historyError.value = null
  try {
    if (action === 'undo') editor.undoAction()
    else editor.redoAction()
    // The last step disables the focused button. Keep the next Tab in the header.
    const pressed = action === 'undo' ? undoButton.value : redoButton.value
    if (pressed && pressed === globalThis.document?.activeElement) {
      const other = action === 'undo' ? redoButton : undoButton
      nextTick(() => { if (pressed.disabled) other.value?.focus() })
    }
  } catch (error) {
    console.error(`design.history.${action}_failed`, error)
    historyError.value = { action, ...liveMessage(action === 'undo' ? 'Couldn’t undo that step.' : 'Couldn’t redo that step.') }
  }
}

function showFailure(error: unknown) {
  storage.markFailed()
  console.error('canvas-init-failed', error)
  failure.value = { message: `The canvas couldn’t start. ${error instanceof Error ? error.message : String(error)}` }
}

function onReady() {
  canvasReady.value = true
  if (launch.kind === 'document') return openSaved(launch.id)
  if (launch.kind === 'template') return openTemplate(launch.template)
  if (launch.kind === 'import') return openImported(launch.key)
  const size = launch.kind === 'job'
    ? { width: launch.job.defaultWidth, height: launch.job.defaultHeight }
    : launch.size
  if (size) {
    try {
      editor.setReadOnly(false) // for our own frame; markReady opens the canvas to the person
      editor.createShape('FRAME', 0, 0, size.width, size.height)
      editor.zoomToFit()
    } catch (error) { return showFailure(error) }
  }
  storage.markReady({ title: initialTitle, job: initialJob })
}

async function openImported(key: string) {
  failure.value = null
  storage.markLoading()
  let file: File | null = null
  try { file = await createPendingFileStore().take(key) }
  catch (error) {
    storage.markFailed()
    console.error('design.import.read_failed', error)
    // The file may still be there, so its address stays too.
    failure.value = {
      message: `${thisPlace}’s storage couldn’t be read, so the file didn’t open. Try again, or choose it with Open.`,
      retry: () => openImported(key),
    }
    return
  }
  storage.markFailed() // Open takes over from here, whether this file opens or not
  if (!file) failure.value = { message: 'That file is no longer waiting to open. Choose it again with Open.' }
  // Its key works once. A saved design has put its own address there; anything else would fail on reload.
  if (!file || !(await storage.openFile(file))) window.history.replaceState(null, '', window.location.pathname)
}

function openSaved(id: string) {
  failure.value = null
  void storage.restore(id)
}

async function openTemplate(id: string) {
  failure.value = null
  storage.markLoading()
  const template = getTemplate(id)
  if (!template) { storage.markFailed(); failure.value = { message: 'Template not found. Check the link, choose another template or open a file.', choose: true }; return }
  try {
    await loadTemplateIntoGraph(graph, page.id, await template.loadTree(), { pictures: template.pictures })
    editor.zoomToFit()
    storage.markReady({ title: template.title, job: template.job })
  } catch (error) {
    storage.markFailed()
    console.error('design.template.load_failed', template.id, error)
    failure.value = { message: `Couldn’t open “${template.title}”. Try again, choose another template or open a file.`, retry: () => openTemplate(id), choose: true }
  }
}
</script>

<template>
  <!-- Guide deletion listens on window independently of the canvas shortcuts. Keep native field editing. -->
  <header class="topbar" @keydown.delete.stop>
    <div class="topbar-start">
      <a class="brand" href="/" @click="goToStart"><img src="/favicon.svg" alt="" width="28" height="28"><span>hubnx Design</span></a>
      <KeyboardShortcuts />
    </div>
    <div id="toolbar">
      <div class="toolbar-group toolbar-file">
        <FileControls :storage="storage" :canvas-ready="canvasReady" @announce="announce" />
        <button ref="appearanceButton" type="button" class="icon-button appearance-button" title="Appearance" aria-label="Appearance"
          aria-controls="editor-appearance" :aria-expanded="appearanceOpen" @click="toggleAppearance">
          <svg class="icon-toolbar" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 18a6 6 0 0 0 0-12Z"/></svg>
        </button>
        <div v-if="view.canChoose" class="view-choice" role="group" aria-label="Editor view">
          <button v-for="option in (['easy', 'designer'] as const)" :key="option" type="button"
            class="choice-segment" :class="{ selected: view.effective === option }"
            :aria-pressed="view.effective === option" @click="view.choose(option)">
            <svg v-if="view.effective === option" class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
            <span>{{ option === 'easy' ? 'Easy' : 'Designer' }}</span>
          </button>
        </div>
      </div>
      <div class="toolbar-group toolbar-history" role="group" aria-label="History">
        <button ref="undoButton" type="button" class="icon-button" :disabled="!canUndo" :aria-label="canUndo ? undoHint : 'Undo'"
          :aria-description="canUndo ? undefined : 'Nothing to undo'" :title="undoHint"
          aria-keyshortcuts="Control+Z Meta+Z" @click="runHistory('undo')">
          <svg class="icon-toolbar" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" /></svg>
        </button>
        <button ref="redoButton" type="button" class="icon-button" :disabled="!canRedo" :aria-label="canRedo ? redoHint : 'Redo'"
          :aria-description="canRedo ? undefined : 'Nothing to redo'" :title="redoHint"
          aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z" @click="runHistory('redo')">
          <svg class="icon-toolbar" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 14l5-5l-5-5" /><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13" /></svg>
        </button>
        <span v-if="historyError" class="inline-error">
          <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
          <span>{{ historyError.message }}</span>
          <button type="button" class="button-quiet" @click="runHistory(historyError.action)">Retry</button>
        </span>
      </div>
      <FindReplace v-if="editable" />
      <div class="toolbar-group toolbar-actions">
        <AccessibilityCheck v-model:visible="auditOpen" :disabled="!editable" />
        <button ref="downloadButton" type="button" :class="downloadOpen ? 'button-secondary' : 'button-main'" aria-haspopup="dialog"
          aria-keyshortcuts="Control+Shift+E Meta+Shift+E" :disabled="!editable" @click="openDownload">Download</button>
        <button type="button" class="button-quiet on-site" aria-haspopup="dialog" @click="writeFeedback">Feedback</button>
      </div>
    </div>
  </header>
  <section id="editor-appearance" :hidden="!appearanceOpen" aria-labelledby="appearance-title"
    @focusin="appearanceFocused = true" @focusout="appearanceFocused = false"
    @keydown.delete.stop @keydown.esc.stop="toggleAppearance">
    <div class="panel-header">
      <h2 id="appearance-title">Appearance</h2>
      <button ref="appearanceClose" type="button" class="button-quiet" @click="toggleAppearance">Close</button>
    </div>
    <div class="panel-body">
      <AppearancePanel v-if="appearanceMounted" :shortcuts-disabled="!appearanceOpen || dialogOpen || !!editor.state.editingTextId"
        @size-change="uiSize = $event" @feedback-change="feedbackVersion++" />
    </div>
  </section>
  <div v-if="activeFailure" class="shell-alert">
    <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
    <span>{{ activeFailure.message }}</span>
    <button v-if="activeFailure.retry" type="button" class="button-secondary" @click="activeFailure.retry()">Retry</button>
    <a v-if="activeFailure.choose" class="button-secondary" href="/">Choose a template</a>
  </div>
  <div v-if="tryCanvasAgain" class="shell-alert" role="alert">
    <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
    <span>The canvas can’t draw right now. Your design is safe.</span>
    <button type="button" class="button-secondary" @click="tryCanvasAgain()">Try again</button>
  </div>
  <div v-if="missedPage" class="shell-alert" role="alert">
    <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
    <span>Couldn’t show that page.</span>
    <button type="button" class="button-secondary" @click="showPage(missedPage)">Retry</button>
    <button type="button" class="button-quiet" @click="missedPage = ''">Dismiss</button>
  </div>
  <div v-if="cannotAdd" class="shell-alert" role="alert">
    <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
    <span data-private>{{ cannotAdd }}</span>
    <button type="button" class="button-quiet" @click="cannotAdd = ''">Dismiss</button>
  </div>
  <div v-if="stayed" class="shell-alert" role="alert">
    <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></svg>
    <span>Your last change isn’t saved, so you’re still here. Press {{ stayed === 'back' ? 'Back' : 'the logo' }} again to leave without it.</span>
  </div>
  <MissingFonts v-if="editable" v-model:open="fontsOpen" />
  <MemoryMeter />
  <!-- Designs are never uploaded, so a report's picture leaves out what is marked data-private: all that shows the design,
    its words or its names. The marks elsewhere in the editor are the few places outside this one. -->
  <main class="editor-main" data-private :data-view="view.effective" :data-band="view.band">
    <EasyControls v-if="view.effective === 'easy'" ref="easyControls" :canvas-ready="editable" :view="view"
      :commit-hidden-drafts="storage.commitHiddenDrafts" @typing="showDone" @announce="announce" />
    <div ref="designerLeft" id="designer-left" class="designer-host"></div>
    <div id="canvas">
      <EditorCanvas :dialog-open="dialogOpen || appearanceFocused" :editable="editable" :view="view.effective" :layout="layout"
        :commit-hidden-drafts="storage.commitHiddenDrafts"
        :pending-undo="!!pendingStep" :edit-text="editText" :add-text="addText" @ready="onReady" @download="openDownload" @page="showPage" @open="storage.openFile($event)" @tell="cannotAdd = $event" @failed="showFailure" @blank="tryCanvasAgain = $event" />
    </div>
    <div ref="designerToolbar" id="designer-toolbar" class="designer-host"></div>
    <div ref="designerRight" id="right-panel"></div>
    <DesignerControls v-if="view.effective === 'designer' && designerLeft && designerToolbar && designerRight"
      :left-host="designerLeft" :toolbar-host="designerToolbar" :right-host="designerRight" :spacing="spacing"
      :canvas-ready="editable" :view="view" @page="showPage" />
  </main>
  <ClearingNotice :storage="storage" @announce="announce" />
  <div v-if="savedNotice" class="shell-notice shell-saved">
    <svg class="icon-row" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
    <span class="shell-notice-text">{{ savedNotice }}</span>
    <button ref="dismissSavedButton" type="button" class="button-quiet" @click="dismissSavedNotice">Dismiss</button>
  </div>
  <div class="visually-hidden" data-private :aria-live="downloadOpen ? undefined : 'polite'">
    <span :key="announcement.key">{{ announcement.message }}</span>
    <span :key="historyError?.key">{{ historyError?.message }}</span>
    <span>{{ activeFailure?.message }}</span>
  </div>
  <div id="dialogs">
    <DownloadDialog v-if="downloadOpen" :commit-drafts="() => spacing.commitAll('all')" @close="closeDownload">
      <!-- Autosave can finish while the rest of the editor is inert. -->
      <span :key="announcement.key" class="visually-hidden">{{ announcement.message }}</span>
    </DownloadDialog>
  </div>
</template>
