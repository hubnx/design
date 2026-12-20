// The one door to the engine: only this folder imports @open-pencil/*, so an upgrade touches one folder
// (docs/gate0.md › Check 4; engine-boundary.test.ts enforces it).
import { reactive } from 'vue'
import { createDefaultEditorState, createEditor, type Editor } from '@open-pencil/core'
import { designJSXRenderer } from '@open-pencil/core/design-jsx'
import { SceneGraph } from '@open-pencil/scene-graph'
import { keepFontsOnOurSite } from './fonts.ts'
import { bundledIcons } from './icons.ts'

export { provideEditor, useEditor } from '@open-pencil/vue'
export { CanvasRoot, CanvasSurface } from '@open-pencil/vue/canvas'
export { useEditorKeyboard } from '@open-pencil/vue/editor/keyboard'
export { downloadDimensions, exportDesign, isRaster, type DesignExportOptions, type DownloadFormat } from './export.ts'
export type { Editor }
export type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

/** An editor on an empty document, drawing with our own fonts and icons only. */
export function createDesignEditor() {
  keepFontsOnOurSite()
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  if (!page) throw new Error('Expected an initial page')
  const editor = createEditor({ graph, state: reactive(createDefaultEditorState(page.id)), icons: bundledIcons })
  // The JSX renderer takes its icons separately from the editor; without them it asks Iconify's servers.
  const jsx = designJSXRenderer(bundledIcons)
  const render = (source: string, options: { x?: number; y?: number } = {}) => jsx.renderJSX(graph, source, { parentId: page.id, ...options })
  return { editor, graph, page, render }
}
