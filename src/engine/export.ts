import type { Editor } from '@open-pencil/core'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { BUILTIN_IO_FORMATS, extractExportGraph, IORegistry, type ExportRequest } from '@open-pencil/core/io'
import { exportBounds, MAX_RASTER_PIXELS, rasterSize } from '@open-pencil/core/io/formats/raster'
import { WHITE } from '@open-pencil/scene-graph/constants'
import { paintShows } from '@open-pencil/scene-graph/paints'

const io = new IORegistry(BUILTIN_IO_FORMATS)
export type DownloadFormat = 'png' | 'jpg' | 'webp' | 'svg' | 'pdf' | 'fig'
export interface DesignExportOptions {
  format: DownloadFormat
  scope: 'page' | 'selection' | 'document'
  scale?: number
  quality?: number
  transparent?: boolean
  fileName?: string
}

export function isRaster(format: DownloadFormat) {
  return io.getFormat(format)?.category === 'raster'
}

function exportLayers(editor: Editor, scope: DesignExportOptions['scope']) {
  const { currentPageId, selectedIds } = editor.state
  if (scope === 'selection' && selectedIds.size) {
    const nodeIds = [...selectedIds].filter(id =>
      !editor.graph.closest(id, node => node.id !== id && selectedIds.has(node.id)))
    return { target: { scope: 'selection', nodeIds } as const, nodeIds }
  }
  const nodeIds = editor.graph.getNode(currentPageId)?.childIds ?? []
  return { target: { scope: 'page', pageId: currentPageId } as const, nodeIds }
}

export function downloadDimensions(editor: Editor, scope: DesignExportOptions['scope'], scale: number) {
  const { nodeIds } = exportLayers(editor, scope)
  const bounds = exportBounds(editor.graph, nodeIds)
  return bounds && rasterSize(bounds, scale)
}

function exportRequest(editor: Editor, { format, scope, transparent, fileName }: DesignExportOptions): ExportRequest {
  if (format === 'fig') return { graph: editor.graph, target: { scope: 'document' }, fileName }

  const { target, nodeIds } = exportLayers(editor, scope)
  if (!nodeIds.length) throw new Error('Nothing to export')
  const clear = transparent && (format === 'png' || format === 'svg')
  const backgrounds = nodeIds.filter(id => {
    const node = editor.graph.getNode(id)
    return node?.type === 'FRAME' && (clear || !node.fills.some(paintShows))
  })
  if (!backgrounds.length) return { graph: editor.graph, target, fileName }

  let graph = editor.graph
  if (clear || format === 'jpg') {
    graph = extractExportGraph(graph, target).graph
    for (const id of backgrounds) {
      graph.updateNode(id, { fills: clear ? [] : [{ type: 'SOLID', color: WHITE, opacity: 1, visible: true }] })
    }
  }
  // OpenPencil trims transparent margins on page rasters. Naming all page roots keeps the full frame.
  if (format === 'png' || format === 'webp') return { graph, target: { scope: 'selection', nodeIds }, fileName }
  return { graph, target, fileName }
}

export async function exportDesign(editor: Editor, options: DesignExportOptions) {
  const { format, scale = 1, quality } = options
  try {
    const request = exportRequest(editor, options)
    const { renderer } = editor
    const context = renderer ? { canvasKit: await getCanvasKit(), renderer } : undefined
    let settings
    if (isRaster(format)) settings = { format: format.toUpperCase(), scale, quality }
    if (format === 'svg') settings = { xmlDeclaration: true, colorSpace: 'srgb' }
    if (format === 'fig') settings = { renderThumbnail: true, documentName: editor.state.documentName }

    const { data, mimeType, extension, warnings } = await io.exportContent(format, request, settings, context)
    return { data, mimeType, extension, warnings: warnings?.map(warning => warning.message) ?? [] }
  } catch (error) {
    console.error('design.export.failed', format, error)
    if (error instanceof RangeError && isRaster(format)) {
      const side = Math.sqrt(MAX_RASTER_PIXELS)
      throw new Error(`This image exceeds the pixel count of ${side} × ${side} px. Try a lower scale or a smaller selection.`)
    }
    if (error instanceof Error && error.message === 'Nothing to export') {
      throw new Error('There’s nothing to download. Add something to the page or select a visible layer.')
    }
    throw new Error('Couldn’t export this design. Try again or choose another file type.')
  }
}
