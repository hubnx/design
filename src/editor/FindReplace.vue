<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { findTextMatches, focusTextMatch, replaceTextMatches, useDocumentShortcuts, useEditor, type TextMatch } from '../engine/index.ts'

const editor = useEditor()
const documentShortcuts = useDocumentShortcuts()
const opener = useTemplateRef<HTMLButtonElement>('opener')
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const field = useTemplateRef<HTMLInputElement>('field')
const open = ref(false)
const query = ref('')
const replacement = ref('')
const matchCase = ref(false)
const wholeWord = ref(false)
const allPages = ref(false)
const index = ref(0)
const status = ref('')

const search = computed(() => {
  if (!open.value || !query.value) return []
  void editor.state.sceneVersion
  try {
    return findTextMatches(editor.graph, query.value, {
      pageId: allPages.value ? undefined : editor.state.currentPageId,
      matchCase: matchCase.value, wholeWord: wholeWord.value,
    })
  } catch {
    console.error('design.find.search_failed')
    return null
  }
})
const matches = computed(() => search.value ?? [])
const current = computed(() => matches.value[index.value])
const preview = computed(() => {
  if (!current.value) return
  const { text, start, end } = current.value
  const context = 24
  return {
    before: (start > context ? '…' : '') + text.slice(Math.max(0, start - context), start),
    match: text.slice(start, end),
    after: text.slice(end, end + context) + (end + context < text.length ? '…' : ''),
  }
})
const canReplace = computed(() => current.value && !current.value.locked && current.value.pageId === editor.state.currentPageId)
const counter = computed(() => {
  if (!search.value) return 'Couldn’t search all pages.'
  if (!current.value) return matches.value.length ? 'No matches on this page' : 'No matches'
  return `${index.value + 1} of ${matches.value.length}${current.value.locked ? ' · Locked' : ''}`
})

let focused: TextMatch | undefined
let beforeReplace = new WeakMap<object, TextMatch>()
const stopHistory = editor.onEditorEvent('history:changed', (change, step) => {
  if (change !== 'undo' || !step) return
  const restored = beforeReplace.get(step)
  if (restored) {
    void focusTextMatch(editor)
    focused = restored
    status.value = ''
  }
})
watch([open, query, matchCase, wholeWord, allPages], () => {
  beforeReplace = new WeakMap()
  index.value = 0
  return navigate(0)
})
watch([() => editor.state.currentPageId, () => editor.state.selectedIds], followSelection)
function followSelection() {
  if (!open.value) return
  const { currentPageId: pageId, selectedIds: selected } = editor.state
  // A page switch made by Next or Previous already has an occurrence to show.
  const isSelected = (match: TextMatch) => selected.has(match.ownerId ?? match.nodeId)
  if (focused?.pageId === pageId && (!selected.size || isSelected(focused))) return
  const at = selected.size ? matches.value.findIndex(match => match.pageId === pageId && isSelected(match)) : -1
  if (at < 0 && focused?.pageId === pageId) return
  index.value = at >= 0 ? at : matches.value.findIndex(match => match.pageId === pageId)
  focused = current.value
}
watch(matches, results => {
  const anchor = focused
  // Undo can bring back all the results without changing which layer is selected.
  if (!anchor) return followSelection()
  // Replace all can leave the query anywhere inside the replacement.
  const at = results.findIndex(match => match.nodeId === anchor.nodeId &&
    match.start >= anchor.start && match.end <= anchor.end)
  if (at >= 0) {
    index.value = at
    focused = results[at]
    return
  }
  const layer = results.findIndex(match => match.nodeId === anchor.nodeId)
  if (layer >= 0) index.value = layer
  else if (index.value >= results.length) index.value = 0
  return focusCurrent()
})

async function focusCurrent() {
  const target = current.value
  focused = target
  try { await focusTextMatch(editor, target) }
  catch {
    if (target !== focused) return
    console.error('design.find.focus_failed')
    status.value = 'Couldn’t show that match.'
  }
}

function navigate(step: number) {
  status.value = ''
  const count = matches.value.length
  if (index.value < 0 && step < 0) index.value = 0
  index.value = count ? (index.value + step + count) % count : 0
  return focusCurrent()
}

function replace(action: 'Replace' | 'Replace all') {
  if (action === 'Replace' && !canReplace.value) return
  const targets = action === 'Replace' ? [current.value!] : matches.value
  const anchor = current.value
  const previous = editor.undo.peekUndo()
  let result
  try { result = replaceTextMatches(editor, targets, replacement.value, action) }
  catch {
    console.error('design.find.replace_failed')
    status.value = 'Couldn’t replace text. Try again.'
    return
  }
  const { replaced, skippedLocked, skippedPaths } = result
  const step = editor.undo.peekUndo()
  if (replaced && anchor && step && step !== previous) beforeReplace.set(step, anchor)
  const pathWarning = 'Skipped text on a path. Check for missing fonts.'
  if (action === 'Replace') {
    if (skippedPaths) {
      status.value = pathWarning
      return
    }
    // A case change can leave a match inside the replacement. Advance past it.
    const target = targets[0]!
    const end = target.start + replacement.value.length
    while (current.value?.nodeId === target.nodeId && current.value.start < end) index.value++
    return navigate(0)
  }
  // Earlier replacements in this layer move the start of the focused occurrence.
  if (anchor && !anchor.locked && !skippedPaths?.has(anchor.nodeId)) {
    let start = anchor.start
    for (let i = index.value - 1; i >= 0; i--) {
      const earlier = targets[i]!
      if (earlier.nodeId !== anchor.nodeId) break
      start += replacement.value.length - (earlier.end - earlier.start)
    }
    focused = { ...anchor, start, end: start + replacement.value.length }
  }
  status.value = `Replaced ${replaced}.`
  if (skippedLocked) {
    const layers = new Set(targets.filter(match => match.locked).map(match => match.nodeId)).size || skippedLocked
    status.value += ` ${layers} locked layer${layers === 1 ? '' : 's'} skipped.`
  }
  if (skippedPaths) status.value += ` ${pathWarning}`
}

function show() {
  if (!open.value || dialog.value!.open === false) {
    open.value = true
    dialog.value!.show()
  }
  field.value!.focus()
  field.value!.select()
}

function close() {
  open.value = false
  status.value = ''
  dialog.value!.close()
  opener.value!.focus()
}

function onClose() {
  if (dialog.value?.open || !open.value) return
  open.value = false
  status.value = ''
  opener.value?.focus()
}

function keydown(event: KeyboardEvent) {
  const target = event.target as Element | null
  if (target?.closest?.('dialog:modal')) return
  if (event.key === 'Escape' && open.value) {
    if (target?.closest?.('#editor-appearance')) return
    event.preventDefault()
    event.stopImmediatePropagation()
    close()
  } else if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'f') {
    event.preventDefault()
    event.stopPropagation()
    show()
  }
}

onMounted(() => window.addEventListener?.('keydown', keydown, { capture: true }))
onUnmounted(() => {
  stopHistory()
  if (focused) { focused = undefined; void focusTextMatch(editor) }
  window.removeEventListener?.('keydown', keydown, { capture: true })
})
</script>

<template>
  <div class="toolbar-group">
    <button ref="opener" class="icon-button" aria-label="Find and replace" title="Find and replace (Ctrl/⌘+F)"
      aria-haspopup="dialog" aria-keyshortcuts="Control+F Meta+F" @click="show">
      <svg class="icon-toolbar" aria-hidden="true" viewBox="0 0 24 24"><path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/></svg>
    </button>
    <dialog ref="dialog" data-private role="dialog" aria-labelledby="find-title" @close="onClose" @keydown="documentShortcuts">
      <div class="panel-header">
        <h2 id="find-title">Find and replace</h2>
        <button class="icon-button" aria-label="Close" title="Close (Esc)" @click="close">
          <svg class="icon-toolbar" aria-hidden="true" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="panel-body">
        <label>Find
          <input ref="field" v-model="query" class="title-field" autofocus
            @keydown.enter.prevent="navigate($event.shiftKey ? -1 : 1)">
        </label>
        <div class="row">
          <output>{{ counter }}</output>
          <button class="icon-button" aria-label="Previous" title="Previous (Shift+Enter)" :disabled="!matches.length" @click="navigate(-1)">
            <svg class="icon-toolbar" aria-hidden="true" viewBox="0 0 24 24"><path d="m18 15-6-6-6 6"/></svg>
          </button>
          <button class="icon-button" aria-label="Next" title="Next (Enter)" :disabled="!matches.length" @click="navigate(1)">
            <svg class="icon-toolbar" aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>
          </button>
        </div>
        <div v-if="preview" class="preview" dir="auto">{{ preview.before }}<mark>{{ preview.match }}</mark>{{ preview.after }}</div>
        <label>Replace
          <input v-model="replacement" class="title-field">
        </label>
        <div class="row options">
          <label><input v-model="matchCase" type="checkbox"> Match case</label>
          <label><input v-model="wholeWord" type="checkbox"> Whole word</label>
          <label><input v-model="allPages" type="checkbox"> All pages</label>
        </div>
        <div class="row">
          <button class="button-secondary" :disabled="!canReplace" @click="replace('Replace')">Replace</button>
          <button class="button-secondary" :disabled="!matches.length" @click="replace('Replace all')">Replace all</button>
        </div>
        <div role="status">{{ status }}</div>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
dialog {
  position: fixed; z-index: 1; inset: calc(var(--height-topbar) + var(--space-2)) var(--gutter-dialog) auto auto;
  width: min(var(--width-dock) + var(--width-card-min), 100% - 2 * var(--gutter-dialog));
  max-height: calc(100dvh - var(--height-topbar) - var(--space-8)); overflow: auto;
  box-sizing: border-box; margin: 0; padding: 0; border: 0; border-radius: var(--radius-panel);
  background: var(--surface); color: var(--ink); box-shadow: var(--shadow);
}
/* The toolbar can wrap to several rows on a phone. */
@supports (top: anchor(bottom)) {
  :global(.topbar) { anchor-name: --find-topbar; }
  dialog {
    top: calc(anchor(--find-topbar bottom) + var(--space-2));
    max-height: calc(100dvh - anchor-size(--find-topbar height) - var(--space-8));
  }
}
svg { fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
label { display: grid; gap: var(--space-1); }
.title-field { width: 100%; box-sizing: border-box; min-width: 0; }
.row { display: flex; flex-wrap: wrap; align-items: center; justify-content: end; gap: var(--space-2); }
output { margin-right: auto; font-variant-numeric: var(--font-numeric); }
.preview { white-space: pre-wrap; overflow-wrap: anywhere; }
mark { background: var(--accent); color: var(--on-accent); }
.options { justify-content: space-between; }
.options label { display: flex; align-items: center; min-height: var(--touch-min); gap: var(--space-2); }
input[type=checkbox] {
  appearance: none; width: var(--space-4); height: var(--space-4); margin: 0; border-radius: var(--space-1);
  background: var(--page); border: var(--stroke-width) solid var(--edge);
}
input:checked { background: var(--accent); border-color: var(--accent); }
input:checked::after {
  content: ''; display: block; width: var(--space-1); height: var(--space-2); margin: auto;
  border: solid var(--on-accent); border-width: 0 var(--focus-ring-width) var(--focus-ring-width) 0; transform: rotate(45deg);
}
[role=status]:empty { margin-top: calc(-1 * var(--space-3)); }
</style>
