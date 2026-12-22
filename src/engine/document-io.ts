import type { Editor } from '@open-pencil/core'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'

type DocumentSource = { graph: Editor['graph']; state: Pick<Editor['state'], 'documentName'> }

export async function serializeDocument(source: DocumentSource): Promise<Uint8Array> {
  return exportFigFile(source.graph, { documentName: source.state.documentName })
}

/** The file itself can't be read. Anything else openFigBytes throws comes from the design that is open. */
export class UnreadableFileError extends Error {}

interface OpenOptions {
  /** Asked right before the swap: undefined swaps, true asks again and false leaves the open design. */
  savePending?: () => Promise<boolean> | undefined
  deferRelease?: (graph: Editor['graph'], release: () => void) => void
}

/** Ends typing, nudges, paths and drags on the design they were made in. With none in progress it changes nothing. */
function endEdits(editor: Editor) {
  const { penState, nodeEditState, editingTextId } = editor.state
  editor.cancelGesture()
  if (penState) editor.penCommit(false)
  if (nodeEditState) editor.exitNodeEditMode(true, { release: true })
  if (editingTextId) editor.commitTextEdit()
  editor.flushNudge()
}

export async function openFigBytes(editor: Editor, bytes: Uint8Array | ArrayBuffer, options: OpenOptions = {}): Promise<boolean> {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  if (!view.byteLength) throw new UnreadableFileError('This file is empty.')
  // Copy into a tight ArrayBuffer and parse completely before swapping, so corrupt files leave the editor untouched.
  const graph = await parseFigFile(new Uint8Array(view).buffer, { populate: 'first-page' })
    .catch((cause: unknown) => { throw new UnreadableFileError('This file isn’t a .fig file, or is damaged.', { cause }) })
  const previous = editor.graph
  function release(target: Editor['graph']) {
    try { editor.releaseGraphResources(target) }
    catch (error) { console.error('design.open.release_failed', error) }
  }
  try {
    if (!graph.getPages().length) throw new UnreadableFileError('This file has no pages.')
    // Each await admits another edit. Keep the final check and replacement synchronous.
    for (;;) {
      endEdits(editor)
      const saving = options.savePending?.()
      if (!saving) break
      if (!(await saving)) return false
    }
    editor.replaceGraph(graph)
  } catch (error) {
    // replaceGraph can throw from a listener after installing the new graph.
    if (editor.graph !== graph) throw error
    console.error('design.open.replace_failed', error)
  } finally {
    if (editor.graph !== graph) release(graph)
  }
  if (options.deferRelease) options.deferRelease(previous, () => release(previous))
  else release(previous)
  try { editor.zoomToFit() }
  catch (error) { console.error('design.open.fit_failed', error) }
  return true
}
