import type { Editor } from '@open-pencil/core'
import { keepOpenPath, keepOpenText } from './document-io.ts'
import { BUILTIN_IO_FORMATS, extractExportGraph, IORegistry, type ExportRequest } from '@open-pencil/core/io'
import { documentThumbnailSubject, populateAllFigPages } from '@open-pencil/core/io/formats/fig'
import { computeContentBounds, exportBounds, MAX_RASTER_PIXELS, rasterSize, renderThumbnail, thumbnailFrame, withHeadlessExport } from '@open-pencil/core/io/formats/raster'
import { computeAllLayouts } from '@open-pencil/core/layout'
import { prepareGraphFonts } from '@open-pencil/core/text'
import { WHITE } from '@open-pencil/scene-graph/constants'
import { paintOrder } from '@open-pencil/scene-graph/layout'
import { paintShows } from '@open-pencil/scene-graph/paints'
import { sizePDFsForPaper } from './pdf-paper.ts'
import { readArchiveEntry, replaceArchiveEntries, withoutUnusedPictures } from './prune-images.ts'
import { drawAlikeEverywhere } from './svg-shapes.ts'
import { figFontNotice } from './user-fonts.ts'

const io = new IORegistry(BUILTIN_IO_FORMATS)
export type DownloadFormat = 'png' | 'jpg' | 'webp' | 'svg' | 'pdf' | 'fig'
export interface DesignExportOptions {
  format: DownloadFormat
  scope: 'page' | 'selection' | 'document'
  clipboard?: { selectionStillValid: () => boolean }
  scale?: number
  quality?: number
  maxBytes?: number
  transparent?: boolean
  fileName?: string
}

export function isRaster(format: DownloadFormat) {
  return io.getFormat(format)?.category === 'raster'
}

export function supportsTransparentBackground(format: DownloadFormat) {
  return format === 'png' || format === 'webp' || format === 'svg'
}

/** The page's layers. The only frame on a page is the design, so what lies beside it stays out, as in print. */
function pageLayers({ graph, state }: Editor) {
  // Undoing Add page removes the page on screen a moment before the engine opens another.
  const layers = graph.getNode(state.currentPageId)?.childIds ?? []
  const shown = layers.filter((id) => graph.getNode(id)!.visible)
  const frames = shown.filter((id) => graph.getNode(id)!.type === 'FRAME')
  const design = frames.length === 1 && shown.length > 1 && exportBounds(graph, frames)
  if (!design) return [...layers]
  const thickestStroke = (id: string): number => {
    const { strokes, childIds } = graph.getNode(id)!
    return Math.max(0, ...strokes.map(({ weight }) => weight), ...childIds.map(thickestStroke))
  }
  return shown.filter((id) => {
    const layer = exportBounds(graph, [id]) && computeContentBounds(graph, [id])
    if (!layer) return true // It draws nothing, so nobody misses it.
    // One that reaches over the design's edge is still seen on it, be it with the last of a blur or a shadow. A slanted
    // line's square end reaches a fifth of its width further than the engine reckons.
    const end = thickestStroke(id) / 4
    return layer.minX - end < design.maxX && layer.maxX + end > design.minX && layer.minY - end < design.maxY && layer.maxY + end > design.minY
  })
}

function exportLayers(editor: Editor, scope: DesignExportOptions['scope']) {
  const { currentPageId, selectedIds } = editor.state
  if (scope !== 'selection' || !selectedIds.size) return pageLayers(editor)
  const page = editor.graph.getNode(currentPageId)!

  // Stop at each selected root so its descendants are painted only once.
  function selectedRoots(id: string): string[] {
    return selectedIds.has(id) ? [id] : paintOrder(editor.graph.getNode(id)!).flatMap(selectedRoots)
  }
  return selectedIds.size === 1 ? [...selectedIds] : paintOrder(page).flatMap(selectedRoots)
}

type BackgroundOptions = Pick<DesignExportOptions, 'format' | 'transparent'>

function exportGraph(editor: Editor, nodeIds: string[], { format, transparent }: BackgroundOptions) {
  // PDF lays out the page before drawing. Keep siblings in place even for a partial selection.
  const { graph } = extractExportGraph(editor.graph, format === 'pdf'
    ? { scope: 'page', pageId: editor.state.currentPageId } : { scope: 'selection', nodeIds })
  if (transparent && supportsTransparentBackground(format)) {
    for (const id of nodeIds) {
      if (graph.getNode(id)?.type === 'FRAME') graph.updateNode(id, { fills: [] })
    }
  }
  return graph
}

export function downloadDimensions(editor: Editor, scope: DesignExportOptions['scope'], scale: number,
  options?: BackgroundOptions) {
  const nodeIds = exportLayers(editor, scope)
  const graph = options?.transparent && isRaster(options.format) && supportsTransparentBackground(options.format)
    ? exportGraph(editor, nodeIds, options) : editor.graph
  const bounds = exportBounds(graph, nodeIds)
  // The dialog says so when something beside the design stays out.
  const leavesOut = scope === 'page'
    && editor.graph.getChildren(editor.state.currentPageId).some(({ id, visible }) => visible && !nodeIds.includes(id))
  return bounds && { ...rasterSize(bounds, scale), ...leavesOut && { leavesOut } }
}

/** Recovery advice for the person editing the design. It can name private layers. */
export class ExportError extends Error {}

function checkPictures(graph: Editor['graph'], id: string, { includeHidden }: { includeHidden: boolean }) {
  const node = graph.getNode(id)!
  if (!includeHidden && (!node.visible || !node.opacity)) return
  const fills = [
    ...node.fills,
    ...(node.vectorNetwork?.regions.flatMap(region => region.fills ?? []) ?? []),
  ]
  for (const fill of fills) {
    if (fill.type === 'IMAGE' && (includeHidden || paintShows(fill))
      && (!fill.imageHash || !graph.images.get(fill.imageHash)?.length)) {
      throw new ExportError(`The picture on “${node.name}” is missing. Replace it and try again.`)
    }
  }
  for (const child of node.childIds) checkPictures(graph, child, { includeHidden })
}

// Largest span at `min` whose raster size stays at `pixels`, avoiding an extra uncovered edge pixel.
function paperSpan(min: number, pixels: number, scale: number) {
  let span = pixels / scale
  while (Math.ceil(((min + span) - min) * scale) > pixels) {
    span -= Math.max(Math.abs(min) + span, 1) * Number.EPSILON
  }
  return span
}

function hideLayoutGrids(graph: Editor['graph']) {
  const hidden: Array<{ grid: { visible?: boolean }; hadVisible: boolean; visible: boolean | undefined }> = []
  for (const node of graph.getAllNodes()) {
    // Empty lists fall back to the original grids on imported layers.
    for (const grid of node.layoutGrids) {
      if (grid.visible !== false) {
        hidden.push({ grid, hadVisible: 'visible' in grid, visible: grid.visible })
        grid.visible = false
      }
    }
  }
  return () => {
    for (const { grid, hadVisible, visible } of hidden) {
      if (hadVisible) grid.visible = visible
      else delete grid.visible
    }
  }
}

function hasVisibleLayoutGrids(graph: Editor['graph']) {
  for (const node of graph.getAllNodes()) {
    if (node.layoutGrids.some(grid => grid.visible !== false)) return true
  }
  return false
}

function exportRequest(editor: Editor, options: DesignExportOptions): ExportRequest {
  const { format, scope, fileName, scale = 1 } = options
  if (format === 'fig') {
    populateAllFigPages(editor.graph)
    checkPictures(editor.graph, editor.graph.rootId, { includeHidden: true })
    return { graph: editor.graph, target: { scope: 'document' }, fileName }
  }

  const nodeIds = exportLayers(editor, scope)
  if (!nodeIds.length) throw new Error('Nothing to export')
  const graph = exportGraph(editor, nodeIds, options)
  for (const id of nodeIds) checkPictures(graph, id, { includeHidden: false })
  hideLayoutGrids(graph)
  if (format === 'jpg') {
    const bounds = exportBounds(graph, nodeIds)
    if (!bounds) throw new Error('Nothing to export')
    const pageId = editor.state.currentPageId
    const { width, height } = rasterSize(bounds, scale)
    const paper = graph.createNode('RECTANGLE', pageId, {
      x: bounds.minX, y: bounds.minY,
      width: paperSpan(bounds.minX, width, scale), height: paperSpan(bounds.minY, height, scale),
      fills: [{ type: 'SOLID', color: WHITE, opacity: 1, visible: true }],
    })
    graph.insertChildAt(paper.id, pageId, 0)
    nodeIds.unshift(paper.id)
  }
  // Naming all roots prevents OpenPencil from trimming page rasters after measurement.
  return { graph, target: { scope: 'selection', nodeIds }, fileName }
}

/** Text whose font is still on its way would be left out of a picture, or drawn in another font. */
export async function waitForFonts(editor: Editor) {
  const { graph } = editor
  const page = editor.state.currentPageId
  const { changed } = await prepareGraphFonts(graph, [page])
  if (editor.graph !== graph) throw new Error('Another design was opened meanwhile')
  if (!changed) return
  computeAllLayouts(graph, page) // lays the text out in them, as the canvas does
  editor.requestRender()
}

function cutTo(svg: string, viewBox: number[]) {
  const [, , width, height] = viewBox
  return svg.replace(/ width="[^"]+" height="[^"]+" viewBox="[^"]+"/, ` width="${width}" height="${height}" viewBox="${viewBox.join(' ')}"`)
}

async function replaceReusedThumbnail(
  zip: Uint8Array,
  graph: Editor['graph'],
  renderer: Parameters<typeof renderThumbnail>[1],
  canvasKit: Parameters<typeof renderThumbnail>[0],
) {
  const subject = documentThumbnailSubject(graph)
  const frame = subject && thumbnailFrame(graph, subject.pageId, 512, 512, 'contain', subject.nodeIds)
  const png = subject && frame && renderThumbnail(canvasKit, renderer, graph, subject.pageId, 512, 512, 'contain', subject.nodeIds)
  if (!png || !frame) return zip
  const replacements: Record<string, Uint8Array> = { 'thumbnail.png': png }
  const metaBytes = await readArchiveEntry(zip, 'meta.json').catch(() => null)
  if (metaBytes) {
    try {
      const meta = JSON.parse(new TextDecoder().decode(metaBytes))
      if (meta?.client_meta && typeof meta.client_meta === 'object') {
        const { minX, minY, maxX, maxY } = frame.bounds
        meta.client_meta.thumbnail_size = { width: frame.width, height: frame.height }
        meta.client_meta.render_coordinates = { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
        replacements['meta.json'] = new TextEncoder().encode(JSON.stringify(meta))
      }
    } catch { /* keep meta.json unchanged if unreadable */ }
  }
  return replaceArchiveEntries(zip, replacements)
}

export async function exportDesign(editor: Editor, options: DesignExportOptions) {
  const { format, scale = 1, quality, maxBytes } = options
  try {
    keepOpenPath(editor)
    // Clipboard images draw the live text. Recording it for a file would split the typing session at Copy.
    if (!options.clipboard) keepOpenText(editor)
  } catch {
    console.error('design.export.path_failed', format)
    throw new ExportError('The path or text in progress couldn’t be finished, so nothing was downloaded. Try again.')
  }
  try {
    if (format !== 'fig') await waitForFonts(editor)
    // Copy must never take the page fallback if the selection changed while fonts loaded.
    if (options.clipboard && !options.clipboard.selectionStillValid()) {
      throw new ExportError('The selection changed. Select the layers you want to copy and try again.')
    }
    const request = exportRequest(editor, options)
    const shapes = format === 'svg' && request.target.scope === 'selection' ? await drawAlikeEverywhere(request.graph, request.target.nodeIds) : null
    if (format === 'pdf') await sizePDFsForPaper()
    let settings: unknown
    const raster = isRaster(format) ? { format: format.toUpperCase(), scale } : undefined
    if (format === 'svg') settings = { xmlDeclaration: true, colorSpace: 'srgb' }
    if (format === 'fig') settings = { renderThumbnail: true, documentName: editor.state.documentName }

    // Start with clean pictures. Passing the renderer keeps raster export from laying out
    // a partial selection again without its unselected siblings.
    function write(quality?: number) {
      const args = raster ? { ...raster, quality } : settings
      return raster || format === 'fig'
        ? withHeadlessExport(async (renderer, canvasKit) => {
            if (format !== 'fig') return io.exportContent(format, request, args, { renderer, canvasKit })
            let rendered = false
            const renderScene = renderer.renderSceneToCanvas
            renderer.renderSceneToCanvas = function (canvas, graph, pageId, overlays) {
              rendered = true
              const restore = hideLayoutGrids(graph)
              try { return renderScene.call(this, canvas, graph, pageId, overlays) }
              finally { restore() }
            }
            try {
              const result = await io.exportContent(format, request, args, { renderer, canvasKit })
              // Unchanged imported archives are reused verbatim, keeping any grids in their original thumbnail.
              if (!rendered && hasVisibleLayoutGrids(request.graph) && result.data instanceof Uint8Array) {
                return { ...result, data: await replaceReusedThumbnail(result.data, request.graph, renderer, canvasKit) }
              }
              return result
            } finally {
              renderer.renderSceneToCanvas = renderScene
            }
          })
        : io.exportContent(format, request, args)
    }
    // The small preview in a .fig can show a picture that Undo brought back only while the file was written, and nothing in
    // the file would tell. So a design changed meanwhile is written again, without the renderer: given one, the engine
    // draws a preview whatever the settings say.
    function writeFig({ retry }: { retry: boolean }) {
      return retry ? io.exportContent(format, request, { documentName: editor.state.documentName }) : write()
    }
    async function encode(quality?: number) {
      const { data, mimeType, extension, warnings } = await (format === 'fig' ? withoutUnusedPictures(request.graph, writeFig, true) : write(quality))
      const content = shapes?.viewBox ? cutTo(data as string, shapes.viewBox) : data
      const messages = [...warnings?.map(warning => warning.message) ?? [], ...shapes?.warnings ?? []]
      const notice = format === 'fig' && figFontNotice(request.graph)
      if (notice) messages.push(notice)
      return { data: content, mimeType, extension, warnings: messages }
    }

    let result = await encode(quality)
    if (!maxBytes || (format !== 'jpg' && format !== 'webp') || result.data.length <= maxBytes) return result

    const chosen = quality ?? 90
    const minimum = 30
    let low = minimum
    let high = chosen - 1
    let bestQuality = chosen
    // From 100%, the 70 lower qualities can take seven retries to distinguish.
    while (low <= high) {
      const middle = Math.floor((low + high) / 2)
      const candidate = await encode(middle)
      if (candidate.data.length <= maxBytes) {
        result = candidate
        bestQuality = middle
        low = middle + 1
      } else {
        if (middle === minimum) result = candidate
        high = middle - 1
      }
    }

    function size(bytes: number) {
      const kilobytes = Math.ceil(bytes / 1000)
      return kilobytes >= 1000 ? `${kilobytes / 1000} MB` : `${kilobytes} KB`
    }
    result.warnings.push(result.data.length > maxBytes
      ? `Couldn’t get this under ${size(maxBytes)} at this size (the smallest is ${size(result.data.length)}). Try a smaller scale.`
      : `Quality lowered from ${chosen}% to ${bestQuality}% to fit under ${size(maxBytes)}.`)
    return result
  } catch (error) {
    console.error('design.export.failed', format)
    if (error instanceof ExportError) throw error
    if (error instanceof RangeError && isRaster(format)) {
      const side = Math.sqrt(MAX_RASTER_PIXELS)
      throw new ExportError(`This image exceeds the pixel count of ${side} × ${side} px. Try a lower scale or a smaller selection.`)
    }
    if (error instanceof Error && error.message === 'Nothing to export') {
      throw new ExportError('There’s nothing to download. Add something to the page or select a visible layer.')
    }
    throw new ExportError('Couldn’t export this design. Try again or choose another file type.')
  }
}
