// The one door to the engine: only this folder imports @open-pencil/*, so an upgrade touches one folder
// (docs/gate0.md › Check 4; engine-boundary.test.ts enforces it).
import { reactive } from 'vue'
import { createDefaultEditorState, createEditor, type Editor } from '@open-pencil/core'
import { SceneGraph } from '@open-pencil/scene-graph'
import { restoreInstanceAltText } from './alt-text.ts'
import { restoreUserFonts } from './user-fonts.ts'
import { bundledIcons } from './icons.ts'
import { renderJSX } from './templates.ts'

export { provideEditor, useEditor } from '@open-pencil/vue'
export { CanvasRoot, CanvasSurface, useCanvasInput } from '@open-pencil/vue/canvas'
export { safeZoneChoices, safeZoneShape, type SafeZoneChoice, type SafeZoneShape } from './safe-zones.ts'
export { useDocumentShortcuts, useEditorKeyboard } from '@open-pencil/vue/editor/keyboard'
export { shortcutGroups, type ShortcutGroup, type ShortcutRow } from './shortcuts.ts'
export { useSelectionState } from '@open-pencil/vue/editor/selection-state'
export { pageColour, setPageColour, type PageColour } from './page-colour.ts'
export { downloadDimensions, exportDesign, ExportError, isRaster, waitForFonts, type DesignExportOptions, type DownloadFormat } from './export.ts'
export { pictureLuminancePercentiles } from './luminance.ts'
export { ALT_TEXT_MAX_LENGTH, getAltText, setAltText, auditDesign } from './accessibility-audit.ts'
export { endEdits, hasOpenPath, keepOpenPath, keepOpenText, openFigBytes, serializeDocument, UnreadableFileError } from './document-io.ts'
export { listLayers, type LayerRow } from './layers.ts'
export { FigTooLargeError, MAX_IMPORT_BYTES } from '../open-formats.ts'
export { MEMORY_BUDGET_BYTES, measureDocumentMemory } from './memory-budget.ts'
export { blankPageNotice, readAsFig, type OpenableFile } from './open-file.ts'
export { availableFontFamilies, findMissingFonts, replaceMissingFont, replaceAllMissingFonts } from './missing-fonts.ts'
export { findTextMatches, focusTextMatch, replaceTextMatches, type TextMatch } from './find-replace.ts'
export type { Editor }
export { loadTemplateIntoGraph, DESIGN_PLUGIN_ID, REFLOW_FLIP_KEY, REFLOW_OPTIONAL_KEY } from './templates.ts'
export type { TemplateTree } from './template-tree.ts'
export type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

/** An editor on an empty document, drawing with our own fonts and icons only. */
export function createDesignEditor() {
  void restoreUserFonts()
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  if (!page) throw new Error('Expected an initial page')
  const editor = createEditor({ graph, state: reactive(createDefaultEditorState(page.id)), icons: bundledIcons })
  editor.onEditorEvent('page:shown', () => restoreInstanceAltText(editor.graph))
  const render = (source: string, options: { x?: number; y?: number } = {}) => renderJSX(graph, source, { parentId: page.id, ...options })
  return { editor, graph, page, render }
}
