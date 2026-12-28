import type { Editor } from '@open-pencil/core'
import { renderThumbnail } from '@open-pencil/core/io/formats/raster'

export function recentPreview(editor: Editor) {
  try {
    const { renderer, graph, state } = editor
    return renderer ? renderThumbnail(renderer.ck, renderer, graph, state.currentPageId, 240, 180, 'contain') : null
  } catch {
    console.error('design.preview.capture_failed')
    return null
  }
}
