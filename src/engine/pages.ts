// Which page is on the canvas, so that nothing being typed or drawn moves to another one with it.
import type { Editor } from '@open-pencil/core'
import { endEdits } from './document-io.ts'

/** Shows a page. What is being typed, drawn or moved ends on the page it was started on, also when it started while this one loaded. */
export async function openPage(editor: Editor, id: string, wanted = () => true) {
  const ready = await editor.preparePage(id) // null once another page or design was asked for
  if (!ready || !wanted() || id === editor.state.currentPageId) return
  endEdits(editor)
  editor.cancelGesture()
  editor.commitPageSwitch(ready)
}

/** The page before or after the one on screen. */
export function pageBeside(editor: Editor, step: 1 | -1) {
  const pages = editor.graph.getPages()
  const at = pages.findIndex(page => page.id === editor.state.currentPageId)
  return at < 0 ? undefined : pages[at + step]?.id
}

const madeOn = new WeakMap<object, string>()

/** A draft may be kept after its page was left. Only redirect the step that edit just made. */
export function rememberNodePage(editor: Editor, id: string, previous: object | undefined) {
  const step = editor.undo.peekUndo()
  const page = editor.graph.pageOf(id)
  if (step && step !== previous && page) madeOn.set(step, page)
}

/**
 * Undo and Redo show the page their step was made on before the engine takes it: it would change another page out of sight,
 * where what is open here goes on, and leaving a page after a path is reopened on it loses Redo.
 */
export function showHistoryPages(editor: Editor, finishDrafts: (action: 'undo' | 'redo') => boolean) {
  const stop = editor.onEditorEvent('history:changed', (change, step) => {
    if (change === 'record' && step) madeOn.set(step, editor.state.currentPageId)
  })
  const { undoAction, redoAction } = editor

  const showingItsPage = (action: 'undo' | 'redo') => () => {
    const act = action === 'undo' ? undoAction : redoAction
    if (editor.state.hostRestrictions.readOnly) return act()
    // A stroke still being drawn is all that is taken back.
    if (editor.state.pencilState) {
      editor.pencilCancel()
      editor.cancelGesture()
      return
    }
    // What has been typed, nudged or placed with the pen becomes a step first: it is what Undo takes back. The engine
    // records a pen point only as Undo starts, through a method its types keep to itself.
    editor.runTextEditStep(() => {})
    editor.flushNudge()
    ;(editor.undo as unknown as { settle(): void }).settle()
    // A folded field can add a step on another page, or fail and leave the previous step alone.
    if (!finishDrafts(action)) return
    const elsewhere = () => {
      const step = action === 'undo' ? editor.undo.peekUndo() : editor.undo.peekRedo()
      const id = step && madeOn.get(step)
      return id && id !== editor.state.currentPageId && editor.graph.getNode(id) ? id : undefined
    }
    if (elsewhere()) {
      endEdits(editor)
      editor.cancelGesture() // a layer still being dragged here would be dropped on the other page
      const pageId = elsewhere() // what just ended may be a step of this page, which then comes first
      // It has been on screen before, so nothing of it is left to load.
      if (pageId && editor.commitPageSwitch({ pageId, generation: editor.pageSwitchCount() })) editor.layOutStaleCurrentPage()
    }
    act()
    // A path opened again takes the keys and the pointer from here, so a text being typed in is left as it stands.
    if (editor.state.editingTextId && (editor.state.penState || editor.state.nodeEditState)) editor.commitTextEdit()
  }
  editor.undoAction = showingItsPage('undo')
  editor.redoAction = showingItsPage('redo')
  return () => {
    stop()
    Object.assign(editor, { undoAction, redoAction })
  }
}
