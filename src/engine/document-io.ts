import type { Editor } from '@open-pencil/core'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'

export async function serializeDocument(editor: Editor): Promise<Uint8Array> {
  return exportFigFile(editor.graph, { documentName: editor.state.documentName })
}

export async function openFigBytes(editor: Editor, bytes: Uint8Array | ArrayBuffer): Promise<void> {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  if (!view.byteLength) throw new Error('This file is empty.')
  // Copy into a tight ArrayBuffer and parse completely before swapping, so corrupt files leave the editor untouched.
  const graph = await parseFigFile(new Uint8Array(view).buffer, { populate: 'first-page' })
  if (!graph.getPages().length) throw new Error('This file has no pages.')
  const previous = editor.graph
  editor.replaceGraph(graph)
  editor.releaseGraphResources(previous)
  editor.zoomToFit()
}
