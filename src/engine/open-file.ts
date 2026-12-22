import { createEditor, type Editor } from '@open-pencil/core'
import { classifyOpenFile, titleFromOpenFile } from '../open-formats.ts'
import { serializeDocument, UnreadableFileError } from './document-io.ts'

export type OpenableFile = Pick<File, 'name' | 'arrayBuffer'> & { type?: string }

/** The file as .fig bytes: its own, or those of a new design holding the picture or SVG. The open design isn't touched. */
export async function readAsFig(editor: Editor, file: OpenableFile): Promise<Uint8Array> {
  const format = classifyOpenFile(file)
  if (!format) throw new UnreadableFileError('Design doesn’t open this type of file.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (format.kind === 'fig') return bytes

  const documentName = titleFromOpenFile(file.name)
  const placing = createEditor()
  try {
    // The engine decodes a picture, and measures an SVG's text, with the renderer of an open canvas.
    const { renderer } = editor
    if (renderer) placing.setCanvasKit(renderer.ck, renderer)
    const placed = await placing.placeFiles([new File([bytes], file.name || documentName, { type: format.mime })], 0, 0)
      .catch((cause: unknown) => { throw new UnreadableFileError('This file can’t be placed.', { cause }) })
    if (!placed) throw new UnreadableFileError('This file is damaged, or draws nothing.')
    return await serializeDocument({ graph: placing.graph, state: { documentName } })
  } finally {
    placing.dispose()
  }
}

/** What to say when a file opens on a page with nothing on it, which looks like a file that didn't open. */
export function blankPageNotice({ graph, state }: Editor, title: string) {
  if (graph.getChildren(state.currentPageId).length) return null
  const pages = graph.getPages().length
  return pages === 1 ? `“${title}” is open, but there’s nothing on its page.`
    : `“${title}” is open on its page “${graph.getNode(state.currentPageId)?.name}”, which is empty. It has ${pages} pages.`
}
