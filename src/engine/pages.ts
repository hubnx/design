// Which page is on the canvas, so that nothing being typed or drawn moves to another one with it.
import type { Editor } from '@open-pencil/core'
import { endEdits } from './document-io.ts'

/** Shows a page. What is being typed, drawn or moved ends on the page it was started on, also when it started while this one loaded. */
export async function openPage(editor: Editor, id: string) {
  const ready = await editor.preparePage(id) // null once another page or design was asked for
  if (!ready || id === editor.state.currentPageId) return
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

/** Undo and Redo show the page their step was made on: the engine changes it out of sight, and a pen path it reopens would go on from another page. */
export function showHistoryPages(editor: Editor) {
  const madeOn = new WeakMap<object, string>()
  return editor.onEditorEvent('history:changed', (change, step) => {
    if (!step) return
    if (change === 'record') madeOn.set(step, editor.state.currentPageId)
    const pageId = madeOn.get(step)
    if ((change !== 'undo' && change !== 'redo') || !pageId || pageId === editor.state.currentPageId) return
    // It has been on screen before, so nothing of it is left to load.
    if (editor.commitPageSwitch({ pageId, generation: editor.pageSwitchCount() })) editor.layOutStaleCurrentPage()
  })
}
