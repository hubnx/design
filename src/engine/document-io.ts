import type { Editor } from '@open-pencil/core'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'

type DocumentSource = { graph: Editor['graph']; state: Pick<Editor['state'], 'documentName'> }

export async function serializeDocument(source: DocumentSource): Promise<Uint8Array> {
  return exportFigFile(source.graph, { documentName: source.state.documentName })
}

interface OpenOptions {
  savePending?: () => Promise<boolean> | undefined
  deferRelease?: (release: () => void) => void
}

export async function openFigBytes(editor: Editor, bytes: Uint8Array | ArrayBuffer, options: OpenOptions = {}): Promise<boolean> {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  if (!view.byteLength) throw new Error('This file is empty.')
  // Copy into a tight ArrayBuffer and parse completely before swapping, so corrupt files leave the editor untouched.
  const graph = await parseFigFile(new Uint8Array(view).buffer, { populate: 'first-page' })
  const previous = editor.graph
  function release(target: Editor['graph']) {
    try { editor.releaseGraphResources(target) }
    catch (error) { console.error('design.open.release_failed', error) }
  }
  try {
    if (!graph.getPages().length) throw new Error('This file has no pages.')
    // Each await admits another edit. Keep the final check and replacement synchronous.
    for (;;) {
      if (editor.state.editingTextId) editor.commitTextEdit()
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
  if (options.deferRelease) options.deferRelease(() => release(previous))
  else release(previous)
  try { editor.zoomToFit() }
  catch (error) { console.error('design.open.fit_failed', error) }
  return true
}
