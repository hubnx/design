import type { Editor } from '../../src/engine/index.ts'

/** Start the real text editor without a drawing surface. */
export function enableTyping(editor: Editor) {
  const [kit, renderer] = [{}, {}] as Parameters<typeof editor.setCanvasKit>
  editor.setCanvasKit(kit, renderer)
  editor.removeCanvasRenderer(renderer)
}
