import { afterEach, expect, test, vi } from 'vitest'
import { createEditor } from '@open-pencil/core'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { IORegistry } from '@open-pencil/core/io'
import { parseFigFile } from '@open-pencil/core/io/formats/fig'
import { createCanvasKitRasterCodec, headlessRenderer } from '@open-pencil/core/io/formats/raster'
import { SceneGraph } from '@open-pencil/scene-graph'
import { downloadDimensions, exportDesign } from './export.ts'

const background = { type: 'SOLID', visible: true, opacity: 1, color: { r: 1, g: 0, b: 0, a: 1 } } as const
const ink = { ...background, color: { r: 0, g: 0, b: 1, a: 1 } }

function design() {
  const graph = new SceneGraph()
  const editor = createEditor({ graph })
  const pageId = editor.state.currentPageId
  const frame = graph.createNode('FRAME', pageId, { width: 200, height: 100, fills: [background] })
  const child = graph.createNode('FRAME', frame.id, { x: 20, y: 20, width: 120, height: 50, fills: [ink] })
  graph.createNode('TEXT', child.id, { text: 'Print', width: 80, height: 40, fills: [ink] })
  return { editor, graph, frame, child, pageId }
}

afterEach(() => vi.restoreAllMocks())

test('.fig always reopens as the whole editable document even with a selection', async () => {
  const { editor, graph, child, pageId } = design()
  graph.createNode('FRAME', pageId, { name: 'Unselected' })
  editor.state.selectedIds.add(child.id)
  const exportContent = vi.spyOn(IORegistry.prototype, 'exportContent')
  const { data } = await exportDesign(editor, { format: 'fig', scope: 'selection' })
  expect(exportContent.mock.calls[0][1].target).toEqual({ scope: 'document' })
  expect(data).toBeInstanceOf(Uint8Array)
  const restored = await parseFigFile((data as Uint8Array).slice().buffer)
  expect([...restored.nodes.values()].some(node => node.name === 'Unselected')).toBe(true)
  expect([...restored.nodes.values()].some(node => node.text === 'Print')).toBe(true)
})

test('transparent SVG removes only root fills and leaves the design and history alone', async () => {
  const { editor, frame, child } = design()
  const options = { format: 'svg', scope: 'page' } as const
  const original = await exportDesign(editor, options)
  expect(original.data).toContain('fill="#FF0000"')
  const { data, mimeType } = await exportDesign(editor, { ...options, transparent: true })
  expect(mimeType).toBe('image/svg+xml')
  expect(data).toContain('<svg ')
  expect(data).not.toContain('#FF0000')
  expect(data).toContain('fill="#0000FF"')
  expect(data).toContain('Print')
  expect(frame.fills).toEqual([background])
  expect(child.fills).toEqual([ink])
  expect(editor.undo.canUndo).toBe(false)
})

test('SVG returns readable warnings for omitted effects', async () => {
  const { editor, graph, frame } = design()
  graph.updateNode(frame.id, { effects: [{ type: 'GLASS', visible: true } as typeof frame.effects[number]] })
  const result = await exportDesign(editor, { format: 'svg', scope: 'page' })
  expect(result.warnings).toEqual([expect.stringContaining('GLASS')])
})

test('transparent PNG retains full page dimensions and inner artwork at 1×', async () => {
  const { editor, frame } = design()
  const { data } = await exportDesign(editor, { format: 'png', scope: 'page', transparent: true })
  const image = createCanvasKitRasterCodec(await getCanvasKit()).decode(data as Uint8Array)!
  expect([image.width, image.height]).toEqual([200, 100])
  expect(image.data[3]).toBe(0)
  expect(image.data[(30 * image.width + 30) * 4 + 3]).toBe(255)
  expect(frame.fills).toEqual([background])
})

test('JPG uses white for invisible backgrounds without painting the live frame', async () => {
  const { editor, graph, frame } = design()
  graph.updateNode(frame.id, { fills: [{ ...background, visible: false }] })
  const { data } = await exportDesign(editor, { format: 'jpg', scope: 'page' })
  const image = createCanvasKitRasterCodec(await getCanvasKit()).decode(data as Uint8Array)!
  expect([...image.data.slice(0, 4)]).toEqual([255, 255, 255, 255])
  expect(frame.fills[0].visible).toBe(false)
})

test('selection dimensions and WebP pixels use the same scale, falling back to the current page', async () => {
  const { editor, child } = design()
  expect(downloadDimensions(editor, 'selection', 2)).toEqual({ width: 400, height: 200 })
  editor.state.selectedIds.add(child.id)
  const size = downloadDimensions(editor, 'selection', 3)
  expect(size).toEqual({ width: 360, height: 150 })
  const { data } = await exportDesign(editor, { format: 'webp', scope: 'selection', scale: 3 })
  const image = createCanvasKitRasterCodec(await getCanvasKit()).decode(data as Uint8Array)!
  expect(image.width).toBe(size!.width)
  expect(image.height).toBe(size!.height)
})

test.each(['png', 'jpg', 'webp', 'pdf'] as const)('%s reuses the renderer and only rasters take scale and quality', async format => {
  const { editor, pageId } = design()
  const renderer = await headlessRenderer()
  vi.spyOn(editor, 'renderer', 'get').mockReturnValue(renderer)
  const exportContent = vi.spyOn(IORegistry.prototype, 'exportContent')
  const result = await exportDesign(editor, { format, scope: 'selection', scale: 2, quality: 74 })
  const [, request, settings, context] = exportContent.mock.calls[0]
  expect(request.target).toEqual({ scope: 'page', pageId })
  expect(settings).toEqual(format === 'pdf' ? undefined : { format: format.toUpperCase(), scale: 2, quality: 74 })
  expect(context?.renderer).toBe(renderer)
  expect(context?.canvasKit).toBe(await getCanvasKit())
  expect(result.extension).toBe(format)
  if (format === 'pdf') expect(Buffer.from(result.data as Uint8Array).toString('ascii', 0, 5)).toBe('%PDF-')
})

test('empty pages and oversized raster exports log and explain how to recover', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const editor = createEditor()
  const options = { format: 'png', scope: 'page' } as const
  await expect(exportDesign(editor, options)).rejects.toThrow(/nothing to download/i)
  editor.graph.createNode('FRAME', editor.state.currentPageId, { width: 5000, height: 5000, fills: [ink] })
  await expect(exportDesign(editor, { ...options, scale: 2 })).rejects.toThrow(/8192 × 8192/)
  expect(log.mock.calls.map(([event]) => event)).toEqual(['design.export.failed', 'design.export.failed'])
})

test.each(['png', 'webp'] as const)('%s preserves margins on a page with an unfilled root frame', async format => {
  const { editor, graph, frame } = design()
  graph.updateNode(frame.id, { fills: [] })
  const { data } = await exportDesign(editor, { format, scope: 'page' })
  const image = createCanvasKitRasterCodec(await getCanvasKit()).decode(data as Uint8Array)!
  expect([image.width, image.height]).toEqual([200, 100])
})

test('selecting a frame and its child clears only the selected root', async () => {
  const { editor, frame, child } = design()
  editor.state.selectedIds = new Set([frame.id, child.id])
  const { data } = await exportDesign(editor, { format: 'svg', scope: 'selection', transparent: true })
  expect(data).not.toContain('#FF0000')
  expect(data).toContain('<rect')
  expect(data).toContain('fill="#0000FF"')
})
