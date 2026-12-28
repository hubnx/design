import { afterEach, expect, test, vi } from 'vitest'
import { createEditor } from '@open-pencil/core'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { IORegistry } from '@open-pencil/core/io'
import { exportFigFile, isFigPagePending, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { createCanvasKitRasterCodec, headlessRenderer, MAX_RASTER_PIXELS, withHeadlessExport } from '@open-pencil/core/io/formats/raster'
import { SceneGraph } from '@open-pencil/scene-graph'
import { imageHeader } from '@open-pencil/scene-graph/images'
import { stillFramePaint } from '@open-pencil/scene-graph/paints'
import { MAX_PAGE_PIXELS } from '../size.ts'
import { openFigBytes } from './document-io.ts'
import { downloadDimensions, exportDesign } from './export.ts'
import { readArchiveEntry } from './prune-images.ts'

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

/** The width of a .fig's preview, from the PNG itself: 1 is the engine's blank one. */
function previewWidth(file: unknown) {
  const bytes = Buffer.from(file as Uint8Array)
  const png = bytes.indexOf(Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'))
  expect(png).toBeGreaterThan(0)
  return bytes.readUInt32BE(png + 16)
}

test('a .fig has a preview only when the design held still meanwhile, as nothing else in it would tell what that shows', async () => {
  const { editor, graph, child } = design()
  const { exportContent: write } = IORegistry.prototype
  const exportContent = vi.spyOn(IORegistry.prototype, 'exportContent')
  expect(previewWidth((await exportDesign(editor, { format: 'fig', scope: 'document' })).data)).toBeGreaterThan(100)
  expect(exportContent).toHaveBeenCalledTimes(1)
  exportContent.mockImplementationOnce(function (this: IORegistry, ...call) {
    const writing = write.apply(this, call)
    graph.updateNode(child.id, { x: 30 })
    return writing
  })
  const { data } = await exportDesign(editor, { format: 'fig', scope: 'document' })
  expect(exportContent).toHaveBeenCalledTimes(3)
  expect(previewWidth(data)).toBe(1)
  const restored = await parseFigFile((data as Uint8Array).slice().buffer)
  expect([...restored.nodes.values()].some(node => node.x === 30)).toBe(true)
})

test.each(['fig', 'svg'] as const)('a .%s holds a path still being drawn, and none is made while it can’t be finished', async format => {
  const { editor } = design()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const exportContent = vi.spyOn(IORegistry.prototype, 'exportContent')
  editor.setTool('PEN')
  editor.penAddVertex(100, 0)
  editor.penAddVertex(140, 40)
  vi.spyOn(editor, 'penCommit').mockImplementationOnce(() => { throw new Error('Path') })
  await expect(exportDesign(editor, { format, scope: 'page' })).rejects.toThrow('path or text in progress')
  expect(exportContent).not.toHaveBeenCalled()
  await exportDesign(editor, { format, scope: 'page' })
  const { graph } = exportContent.mock.calls[0]![1]
  expect([...graph.getAllNodes()].filter(node => node.type === 'VECTOR' && node.strokes.length)).toHaveLength(1)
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
  expect(frame.fills).toEqual([background])
  expect(child.fills).toEqual([ink])
  expect(editor.undo.canUndo).toBe(false)
})

test('what lies beside a page\'s only frame stays out of its download, and the size says so', async () => {
  const { editor, graph, frame, pageId } = design()
  const green = { ...ink, color: { r: 0, g: 1, b: 0, a: 1 } }
  const beside = graph.createNode('RECTANGLE', pageId, { x: 300, width: 40, height: 40, fills: [green] })
  expect(downloadDimensions(editor, 'page', 1)).toEqual({ width: 200, height: 100, leavesOut: true })
  expect((await exportDesign(editor, { format: 'svg', scope: 'page' })).data).not.toContain('#00FF00')
  // Nobody misses a hidden layer.
  graph.updateNode(beside.id, { visible: false })
  expect(downloadDimensions(editor, 'page', 1)).toEqual({ width: 200, height: 100 })
  // One that reaches over the edge is seen on the design.
  graph.updateNode(beside.id, { visible: true, x: 180 })
  expect(downloadDimensions(editor, 'page', 1)).toEqual({ width: 220, height: 100 })
  expect((await exportDesign(editor, { format: 'svg', scope: 'page' })).data).toContain('#00FF00')
  // So is one that only a blur or a slanted line's square end brings onto it.
  graph.updateNode(beside.id, { x: 225, effects: [{ ...blur, radius: 20 }] })
  expect(downloadDimensions(editor, 'page', 1)).not.toHaveProperty('leavesOut')
  graph.updateNode(beside.id, { x: 300, effects: [] })
  const line = graph.createNode('VECTOR', pageId, {
    x: 222, y: 20, width: 60, height: 60, strokes: [{ ...green, weight: 40, align: 'CENTER', cap: 'SQUARE' }],
    vectorNetwork: { vertices: [{ x: 0, y: 0 }, { x: 60, y: 60 }], segments: [{ start: 0, end: 1, tangentStart: { x: 0, y: 0 }, tangentEnd: { x: 0, y: 0 } }], regions: [] },
  })
  expect(downloadDimensions(editor, 'page', 1)).toEqual({ width: 302, height: 100, leavesOut: true })
  graph.updateNode(line.id, { x: 240 })
  expect(downloadDimensions(editor, 'page', 1)).toEqual({ width: 200, height: 100, leavesOut: true })
  graph.deleteNode(line.id)
  // With two frames, or none, nothing says which layers are the design.
  const second = graph.createNode('FRAME', pageId, { x: 400, width: 50, height: 50 })
  expect(downloadDimensions(editor, 'page', 1)).toEqual({ width: 450, height: 100 })
  graph.deleteNode(second.id)
  graph.deleteNode(frame.id)
  expect(downloadDimensions(editor, 'page', 1)).toEqual({ width: 40, height: 40 })
})

test('SVG returns readable warnings for omitted effects', async () => {
  const { editor, graph, frame } = design()
  graph.updateNode(frame.id, { effects: [{ type: 'GLASS', visible: true } as typeof frame.effects[number]] })
  const result = await exportDesign(editor, { format: 'svg', scope: 'page' })
  expect(result.warnings).toEqual([expect.stringContaining('GLASS')])
})

const blur = { type: 'LAYER_BLUR', radius: 6, visible: true, color: ink.color, offset: { x: 0, y: 0 }, spread: 0 } as const

test('a transparent PNG never replays the opaque picture of the same blurred frame', async () => {
  const { editor, graph, frame } = design()
  graph.updateNode(frame.id, { effects: [blur] })
  vi.spyOn(editor, 'renderer', 'get').mockReturnValue(await headlessRenderer())
  await exportDesign(editor, { format: 'png', scope: 'page' })
  const { data } = await exportDesign(editor, { format: 'png', scope: 'page', transparent: true })
  const image = createCanvasKitRasterCodec(await getCanvasKit()).decode(data as Uint8Array)!
  expect(image.data[(85 * image.width + 180) * 4 + 3]).toBe(0)
})

test('selection size includes the space occupied by an unselected auto-layout sibling', async () => {
  const { editor, graph, frame, child } = design()
  graph.updateNode(frame.id, { layoutMode: 'HORIZONTAL', width: 300 })
  graph.updateNode(child.id, { x: 0, y: 0, width: 100 })
  graph.createNode('RECTANGLE', frame.id, { x: 100, width: 100 })
  const last = graph.createNode('RECTANGLE', frame.id, { x: 200, width: 100, fills: [ink] })
  editor.state.selectedIds = new Set([child.id, last.id])
  const { data } = await exportDesign(editor, { format: 'png', scope: 'selection' })
  const image = createCanvasKitRasterCodec(await getCanvasKit()).decode(data as Uint8Array)!
  expect(image.width).toBe(300)
})

test('SVG paints overlapping selections from back to front', async () => {
  const { editor, graph, frame, child } = design()
  const front = graph.createNode('RECTANGLE', frame.id, { width: 100, height: 100, fills: [background] })
  editor.state.selectedIds = new Set([front.id, child.id])
  const { data } = await exportDesign(editor, { format: 'svg', scope: 'selection' })
  expect(data).toMatch(/#0000FF[\s\S]*#FF0000/)
})

test('a missing picture names its layer and blocks only downloads that include it', async () => {
  const { editor, graph, frame, child } = design()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  graph.createNode('RECTANGLE', frame.id, { name: 'Summer photo', fills: [{ ...ink, type: 'IMAGE', imageHash: 'lost' }] })
  editor.state.selectedIds.add(child.id)
  await exportDesign(editor, { format: 'png', scope: 'selection' })
  await expect(exportDesign(editor, { format: 'png', scope: 'page' })).rejects.toThrow(/Summer photo/)
})

test('transparent PNG size excludes the removed background shadow and keeps the frame and artwork', async () => {
  const { editor, graph, frame } = design()
  graph.updateNode(frame.id, { effects: [{ ...blur, type: 'DROP_SHADOW' }] })
  const options = { format: 'png', scope: 'page', transparent: true } as const
  const size = downloadDimensions(editor, 'page', 1, options)
  const { data } = await exportDesign(editor, options)
  const image = createCanvasKitRasterCodec(await getCanvasKit()).decode(data as Uint8Array)!
  expect([image.width, image.height]).toEqual([200, 100])
  expect(size).toEqual({ width: image.width, height: image.height })
  expect(image.data[3]).toBe(0)
  expect(image.data[(30 * image.width + 30) * 4 + 3]).toBe(255)
  expect(frame.fills).toEqual([background])
})

async function decodeWebP(result: Awaited<ReturnType<typeof exportDesign>>) {
  expect(result.mimeType).toBe('image/webp')
  expect(result.extension).toBe('webp')
  const bytes = result.data as Uint8Array
  expect(imageHeader(bytes)?.type).toBe('image/webp')
  const { width, height, data } = createCanvasKitRasterCodec(await getCanvasKit()).decode(bytes)!
  function pixel(x: number, y: number) {
    const i = (y * width + x) * 4
    return { red: data[i], blue: data[i + 2], alpha: data[i + 3] }
  }
  return { size: { width, height }, pixel }
}

test('WebP toggles the page background without trimming the frame or losing its blue child', async () => {
  const { editor } = design()
  for (const transparent of [false, true, false]) {
    const result = await exportDesign(editor, { format: 'webp', scope: 'page', transparent })
    const { size, pixel } = await decodeWebP(result)
    expect(size).toEqual({ width: 200, height: 100 })
    expect(pixel(0, 0).alpha).toBe(transparent ? 0 : 255)
    const child = pixel(100, 50)
    expect(child.alpha).toBe(255)
    expect(child.blue).toBeGreaterThan(child.red)
  }
})

test('transparent WebP measures without the background shadow and keeps those dimensions through quality retries', async () => {
  const { editor, graph, frame } = design()
  graph.updateNode(frame.id, { effects: [{ ...blur, type: 'DROP_SHADOW' }] })
  const options = { format: 'webp', scope: 'page', scale: 2, quality: 90 } as const
  const opaque = await decodeWebP(await exportDesign(editor, options))
  expect(opaque.size.width).toBeGreaterThan(400)
  expect(opaque.size.height).toBeGreaterThan(200)
  expect(downloadDimensions(editor, 'page', 2, options)).toEqual(opaque.size)

  const clear = { ...options, transparent: true }
  const measured = downloadDimensions(editor, 'page', 2, clear)
  expect(measured).toEqual({ width: 400, height: 200 })
  const full = await exportDesign(editor, clear)
  expect(full.warnings).toEqual([])
  const maxBytes = full.data.length - 1
  const limited = await exportDesign(editor, { ...clear, maxBytes })
  expect(limited.warnings).toEqual([expect.stringContaining('Quality lowered from 90%')])
  expect(limited.data.length).toBeLessThanOrEqual(maxBytes)
  for (const result of [full, limited]) {
    const { size, pixel } = await decodeWebP(result)
    expect(size).toEqual(measured)
    expect(pixel(0, 0).alpha).toBe(0)
    expect(pixel(60, 60).alpha).toBe(255)
  }
})

test('transparent WebP removes a picture fill but keeps the outer stroke and the live picture', async () => {
  const { editor, graph, frame } = design()
  const picture = await exportDesign(editor, { format: 'png', scope: 'page' })
  const fill = stillFramePaint(editor.storeImage(picture.data as Uint8Array))
  graph.updateNode(frame.id, { fills: [fill], strokes: [{ ...ink, weight: 4, align: 'INSIDE' }] })
  const options = { format: 'webp', scope: 'page' } as const
  const opaque = await decodeWebP(await exportDesign(editor, options))
  expect(opaque.pixel(180, 80).alpha).toBe(255)
  const clear = await decodeWebP(await exportDesign(editor, { ...options, transparent: true }))
  expect(clear.pixel(180, 80).alpha).toBe(0)
  expect(clear.pixel(2, 50).alpha).toBe(255)
  expect(frame.fills).toEqual([fill])
})

test('transparent WebP from an imported .fig clears only selected frame roots and preserves edits and history', async () => {
  const source = design()
  source.graph.createNode('RECTANGLE', source.child.id, { x: 90, y: 10, width: 20, height: 20, fills: [background] })
  const editor = createEditor()
  await openFigBytes(editor, await exportFigFile(source.graph))
  const { graph } = editor
  const [outer] = graph.getChildren(editor.state.currentPageId)
  const [inner] = graph.getChildren(outer.id)
  const [text, rectangle] = graph.getChildren(inner.id)
  editor.updateNodeWithUndo(rectangle.id, { name: 'Mark' }, 'Rename')
  editor.updateNodeWithUndo(rectangle.id, { x: 80 }, 'Move')
  editor.undoAction()
  expect(editor.undo.peekUndo()?.label).toBe('Rename')
  expect(editor.undo.peekRedo()?.label).toBe('Move')
  function state() {
    return {
      fills: [outer, inner, text, rectangle].map(node => structuredClone(graph.getNode(node.id)!.fills)),
      text: graph.getNode(text.id)!.text,
      selection: [...editor.state.selectedIds],
      undo: editor.undo.peekUndo(), redo: editor.undo.peekRedo(),
    }
  }
  expect(state().text).toBe('Print')
  async function selection(ids: string[], { transparent = true } = {}) {
    editor.state.selectedIds = new Set(ids)
    const before = state()
    const result = await exportDesign(editor, { format: 'webp', scope: 'selection', transparent })
    expect(state()).toEqual(before)
    return decodeWebP(result)
  }
  const both = [outer.id, inner.id]
  const original = await selection(both, { transparent: false })
  expect(original.pixel(0, 0).alpha).toBe(255)
  const selected = await selection(both)
  expect(selected.pixel(0, 0).alpha).toBe(0)
  expect(selected.pixel(105, 60).alpha).toBe(255)
  const child = await selection([inner.id])
  expect(child.size).toEqual({ width: 120, height: 50 })
  expect(child.pixel(85, 40).alpha).toBe(0)
  expect(child.pixel(100, 20).alpha).toBe(255)
  const mark = await selection([rectangle.id])
  expect(mark.size).toEqual({ width: 20, height: 20 })
  expect(mark.pixel(10, 10).alpha).toBe(255)

  const saved = await exportDesign(editor, { format: 'fig', scope: 'document', transparent: true })
  const reopened = createEditor()
  await openFigBytes(reopened, saved.data as Uint8Array)
  const [frame] = reopened.graph.getChildren(reopened.state.currentPageId)
  const [nested] = reopened.graph.getChildren(frame.id)
  expect(frame.fills[0].color).toEqual(background.color)
  expect(nested.fills[0].color).toEqual(ink.color)
})

test('JPG paints white behind rounded corners and leaves the live frame alone', async () => {
  const { editor, graph, frame } = design()
  graph.updateNode(frame.id, { width: 200.1, height: 100.1, cornerRadius: 25, fills: [{ ...background, visible: false }] })
  const { data } = await exportDesign(editor, { format: 'jpg', scope: 'page' })
  const image = createCanvasKitRasterCodec(await getCanvasKit()).decode(data as Uint8Array)!
  expect([...image.data.slice(0, 4)]).toEqual([255, 255, 255, 255])
  expect([...image.data.slice(-4)]).toEqual([255, 255, 255, 255])
  expect(frame.fills[0].visible).toBe(false)
})

function mockExportSize(bytesPerQualityPoint: number) {
  return vi.spyOn(IORegistry.prototype, 'exportContent').mockImplementation(async (format, _, settings) => ({
    format, extension: format, mimeType: `image/${format}`,
    data: new Uint8Array((settings as { quality: number }).quality * bytesPerQualityPoint),
  }))
}

test.each([
  { format: 'jpg', maxBytes: 50_000, bytes: 50_000,
    warnings: ['Quality lowered from 90% to 50% to fit under 50 KB.'] },
  { format: 'jpg', maxBytes: 100_000, bytes: 90_000, warnings: [] },
  { format: 'jpg', maxBytes: 20_000, bytes: 30_000,
    warnings: ['Couldn’t get this under 20 KB at this size (the smallest is 30 KB). Try a smaller scale.'] },
  { format: 'webp', maxBytes: 72_000, bytes: 72_000,
    warnings: ['Quality lowered from 90% to 72% to fit under 72 KB.'] },
  { format: 'png', maxBytes: 50_000, bytes: 90_000, warnings: [] },
] as const)('$format with a $maxBytes byte limit returns $bytes bytes within the export budget', async ({
  format, maxBytes, bytes, warnings,
}) => {
  const { editor } = design()
  const encode = mockExportSize(1000)
  const result = await exportDesign(editor, { format, scope: 'page', scale: 2, quality: 90, maxBytes })
  expect(result.data).toHaveLength(bytes)
  expect(result.warnings).toEqual(warnings)
  expect(encode.mock.calls.length).toBeLessThanOrEqual(7)
  if (!warnings.length) expect(encode).toHaveBeenCalledOnce()
  const [, original, settings] = encode.mock.calls[0]
  expect(settings).toEqual({ format: format.toUpperCase(), scale: 2, quality: 90 })
  for (const [, request, retry] of encode.mock.calls.slice(1)) {
    expect(request).toBe(original)
    expect(retry).toMatchObject({ format: format.toUpperCase(), scale: 2 })
  }
})

test.each(['jpg', 'webp'] as const)('%s keeps 99% when only 100% exceeds 500 KB', async format => {
  const { editor } = design()
  const encode = mockExportSize(5_050)
  const result = await exportDesign(editor, { format, scope: 'page', quality: 100, maxBytes: 500_000 })
  expect(result.data).toHaveLength(499_950)
  expect(result.warnings).toEqual(['Quality lowered from 100% to 99% to fit under 500 KB.'])
  expect(encode.mock.calls.length).toBeLessThanOrEqual(8)
})

test('even from 100% an impossible WebP limit returns quality 30 within six retries', async () => {
  const { editor } = design()
  const encode = mockExportSize(40_000)
  const result = await exportDesign(editor, { format: 'webp', scope: 'page', quality: 100, maxBytes: 1_000_000 })
  expect(result.data).toHaveLength(1_200_000)
  expect(result.warnings).toEqual([
    'Couldn’t get this under 1 MB at this size (the smallest is 1.2 MB). Try a smaller scale.',
  ])
  expect(encode.mock.calls.length).toBeLessThanOrEqual(7)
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

test.each(['png', 'jpg', 'webp', 'pdf'] as const)('%s omits layout grids (including those without a visible flag) and only rasters take scale and quality', async format => {
  const { editor, graph, child } = design()
  graph.updateNode(child.id, {
    layoutGrids: [
      { pattern: 'COLUMNS', visible: true, color: background.color },
      { pattern: 'COLUMNS', count: 1, alignment: 'STRETCH', gutterSize: 0, offset: 0, color: background.color },
    ],
  })
  const exportContent = vi.spyOn(IORegistry.prototype, 'exportContent')
  const result = await exportDesign(editor, { format, scope: 'selection', scale: 2, quality: 74 })
  const [, request, settings] = exportContent.mock.calls[0]
  expect(request.graph.getNode(child.id)?.layoutGrids.every(grid => grid.visible === false)).toBe(true)
  expect(child.layoutGrids[0].visible).toBe(true)
  expect('visible' in child.layoutGrids[1]).toBe(false)
  expect(settings).toEqual(format === 'pdf' ? undefined : { format: format.toUpperCase(), scale: 2, quality: 74 })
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
  expect(MAX_PAGE_PIXELS).toBe(MAX_RASTER_PIXELS) // the largest page the start page takes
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

test('missing pictures in hidden layers block .fig and missing vector-region pictures block exports', async () => {
  const { editor, graph, frame } = design()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const hidden = graph.createNode('RECTANGLE', frame.id, {
    name: 'Hidden photo', visible: false, fills: [{ ...ink, type: 'IMAGE', imageHash: 'lost-hidden' }],
  })
  await exportDesign(editor, { format: 'png', scope: 'page' })
  await expect(exportDesign(editor, { format: 'fig', scope: 'document' })).rejects.toThrow(/Hidden photo/)
  graph.deleteNode(hidden.id)

  graph.createNode('VECTOR', frame.id, {
    name: 'Masked emblem',
    vectorNetwork: {
      vertices: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }],
      segments: [
        { start: 0, end: 1, tangentStart: { x: 0, y: 0 }, tangentEnd: { x: 0, y: 0 } },
        { start: 1, end: 2, tangentStart: { x: 0, y: 0 }, tangentEnd: { x: 0, y: 0 } },
        { start: 2, end: 0, tangentStart: { x: 0, y: 0 }, tangentEnd: { x: 0, y: 0 } },
      ],
      regions: [{ windingRule: 'NONZERO', loops: [[0, 1, 2]], fills: [{ ...ink, type: 'IMAGE', imageHash: 'lost-region' }] }],
    },
  })
  await expect(exportDesign(editor, { format: 'png', scope: 'page' })).rejects.toThrow(/Masked emblem/)
  await expect(exportDesign(editor, { format: 'fig', scope: 'document' })).rejects.toThrow(/Masked emblem/)
})

test('JPG background matches the export bounds at offset fractional widths without an uncovered edge', async () => {
  const graph = new SceneGraph()
  const editor = createEditor({ graph })
  graph.createNode('FRAME', editor.state.currentPageId, {
    x: 100, y: 0, width: 100.4, height: 100, fills: [{ ...background, visible: false }],
  })
  const size = downloadDimensions(editor, 'page', 3)
  expect(size).toEqual({ width: 302, height: 300 })
  const { data } = await exportDesign(editor, { format: 'jpg', scope: 'page', scale: 3 })
  const image = createCanvasKitRasterCodec(await getCanvasKit()).decode(data as Uint8Array)!
  expect([image.width, image.height]).toEqual([302, 300])
  const rightMiddle = (150 * image.width + (image.width - 1)) * 4
  expect([...image.data.slice(rightMiddle, rightMiddle + 4)]).toEqual([255, 255, 255, 255])
})

test('.fig embedded thumbnail hides layout grids (including omitted visible) while leaving them on the design', async () => {
  const graph = new SceneGraph()
  const editor = createEditor({ graph })
  const frame = graph.createNode('FRAME', editor.state.currentPageId, {
    width: 200, height: 100,
    fills: [{ ...background, color: { r: 1, g: 1, b: 1, a: 1 } }],
    layoutGrids: [
      { pattern: 'COLUMNS', count: 1, alignment: 'STRETCH', gutterSize: 0, offset: 0, visible: true, color: background.color },
      { pattern: 'COLUMNS', count: 1, alignment: 'STRETCH', gutterSize: 0, offset: 0, color: background.color },
    ],
  })
  const { data } = await exportDesign(editor, { format: 'fig', scope: 'document' })
  const thumbnail = await readArchiveEntry(data as Uint8Array, 'thumbnail.png')
  expect(thumbnail).not.toBeNull()
  const image = createCanvasKitRasterCodec(await getCanvasKit()).decode(thumbnail!)!
  const center = (Math.floor(image.height / 2) * image.width + Math.floor(image.width / 2)) * 4
  expect([...image.data.slice(center, center + 4)]).toEqual([255, 255, 255, 255])
  expect(frame.layoutGrids[0].visible).toBe(true)
  expect('visible' in frame.layoutGrids[1]).toBe(false)
})

test('missing hidden picture on an unopened page of an imported .fig still blocks download', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const source = new SceneGraph()
  const firstPage = source.getPages()[0]!
  source.createNode('FRAME', firstPage.id, { width: 100, height: 100, fills: [background] })
  const secondPage = source.addPage('Second page')
  source.createNode('RECTANGLE', secondPage.id, {
    name: 'Unopened photo', visible: false, width: 50, height: 50,
    fills: [{ ...ink, type: 'IMAGE', imageHash: '0'.repeat(40) }],
  })
  const importedBytes = await exportFigFile(source)

  const editor = createEditor()
  await openFigBytes(editor, importedBytes)
  const unopened = editor.graph.getPages()[1]!
  expect(isFigPagePending(editor.graph, unopened.id)).toBe(true)
  await expect(exportDesign(editor, { format: 'fig', scope: 'document' })).rejects.toThrow(/Unopened photo/)
})

test('downloading an unchanged imported .fig replaces a grid-covered thumbnail without dirtying the editor', async () => {
  const source = new SceneGraph()
  const page = source.getPages()[0]!
  source.createNode('FRAME', page.id, {
    width: 200, height: 100,
    fills: [{ ...background, color: { r: 1, g: 1, b: 1, a: 1 } }],
    layoutGrids: [{
      pattern: 'COLUMNS', count: 1, alignment: 'STRETCH', gutterSize: 0, offset: 0, color: background.color,
    }],
  })
  const original = await withHeadlessExport((renderer, ck) =>
    exportFigFile(source, { ck, renderer, documentName: 'Gridded' }))
  const rawThumb = await readArchiveEntry(original, 'thumbnail.png')
  const rawImage = createCanvasKitRasterCodec(await getCanvasKit()).decode(rawThumb!)!
  const rawCenter = (Math.floor(rawImage.height / 2) * rawImage.width + Math.floor(rawImage.width / 2)) * 4
  expect([...rawImage.data.slice(rawCenter, rawCenter + 4)]).not.toEqual([255, 255, 255, 255])

  const editor = createEditor()
  await openFigBytes(editor, original)
  editor.state.documentName = 'Gridded'
  const version = editor.state.sceneVersion

  const { data } = await exportDesign(editor, { format: 'fig', scope: 'document' })
  const thumbnail = await readArchiveEntry(data as Uint8Array, 'thumbnail.png')
  expect(thumbnail).not.toBeNull()
  const image = createCanvasKitRasterCodec(await getCanvasKit()).decode(thumbnail!)!
  const center = (Math.floor(image.height / 2) * image.width + Math.floor(image.width / 2)) * 4
  expect([...image.data.slice(center, center + 4)]).toEqual([255, 255, 255, 255])
  expect(editor.state.sceneVersion).toBe(version)

  const reopened = await parseFigFile((data as Uint8Array).slice().buffer)
  const frame = reopened.getChildren(reopened.getPages()[0]!.id)[0]!
  expect(frame.layoutGrids).toHaveLength(1)
})
