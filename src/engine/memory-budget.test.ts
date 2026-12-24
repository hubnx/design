import { createEditor } from '@open-pencil/core'
import { parseFigFile } from '@open-pencil/core/io/formats/fig'
import { PNG } from 'pngjs'
import { expect, test, vi } from 'vitest'
import { createAutosaveController } from '../storage/autosave.ts'
import { createBrowserStore } from '../storage/browser-store.ts'
import { createStubIndexedDB } from '../storage/stub-idb.ts'
import { openFigBytes } from './document-io.ts'
import { FigTooLargeError, MAX_IMPORT_BYTES, MEMORY_BUDGET_BYTES, measureDocumentMemory } from './index.ts'

vi.mock('@open-pencil/core/io/formats/fig', { spy: true })

function png(width: number, height: number): Uint8Array {
  return new Uint8Array(PNG.sync.write(new PNG({ width, height, fill: true })))
}

const color = { r: 0, g: 0, b: 0, a: 1 }
function paint(imageHash: string) {
  return { type: 'IMAGE' as const, imageHash, color, opacity: 1, visible: true }
}

test('counts encoded and decoded bytes once per live picture, keeps the first name and leaves the graph intact', () => {
  const { graph, state } = createEditor()
  const cover = png(7, 3)
  graph.images.set('cover', cover)
  graph.images.set('unused', png(20, 20))
  graph.createNode('RECTANGLE', state.currentPageId, { name: 'Cover', fills: [paint('cover')] })
  graph.createNode('RECTANGLE', state.currentPageId, { name: 'Copy', fills: [paint('cover')] })
  const before = structuredClone({ nodes: graph.nodes, images: graph.images })

  const bytes = cover.byteLength + 7 * 3 * 4
  const totalBytes = bytes + graph.nodes.size * 1024
  expect(MEMORY_BUDGET_BYTES).toBe(512 * 1024 * 1024)
  expect(measureDocumentMemory(graph)).toEqual({
    totalBytes, ratio: totalBytes / MEMORY_BUDGET_BYTES, level: 'ok', nodeCount: graph.nodes.size, imageCount: 1,
    largestImages: [{ hash: 'cover', name: 'Cover', bytes, width: 7, height: 3 }],
  })
  expect({ nodes: graph.nodes, images: graph.images }).toEqual(before)
})

test('counts stroke, region, styled text, decoration and shader pictures and ranks only the five largest', () => {
  const { graph, state } = createEditor()
  const page = state.currentPageId
  const hashes = ['stroke', 'run', 'fill', 'shader', 'decoration', 'region']
  hashes.forEach((hash, index) => graph.images.set(hash, png(10 * (index + 1), 5)))
  graph.createNode('RECTANGLE', page, {
    fills: [paint('fill')],
    strokes: [{ ...paint('stroke'), weight: 1, align: 'CENTER' }],
    effects: [{ type: 'SHADER', shader: { image: 'shader' }, visible: true, color, offset: { x: 0, y: 0 }, radius: 0, spread: 0 }],
  })
  graph.createNode('VECTOR', page, {
    vectorNetwork: { vertices: [], segments: [], regions: [{ windingRule: 'NONZERO', loops: [], fills: [paint('region')] }] },
  })
  graph.createNode('TEXT', page, {
    text: 'Hi', textDecorationFills: [paint('decoration')],
    styleRuns: [{ start: 0, length: 1, style: { fills: [paint('run')] } }],
  })

  const usage = measureDocumentMemory(graph)
  expect(usage.imageCount).toBe(6)
  expect(usage.largestImages.map(image => image.hash)).toEqual(['region', 'decoration', 'shader', 'fill', 'run'])
})

test('starts warning at 60%, high at 85% and full at 100%', () => {
  const { graph, state } = createEditor()
  const budget = 20 * 1024
  for (const [count, level] of [[11, 'ok'], [12, 'warn'], [16, 'warn'], [17, 'high'], [19, 'high'], [20, 'full'], [21, 'full']] as const) {
    while (graph.nodes.size < count) graph.createNode('RECTANGLE', state.currentPageId)
    expect(measureDocumentMemory(graph, budget)).toMatchObject({ nodeCount: count, level, ratio: count / 20 })
  }
})

test('a browser autosave over the import limit restores its layers and pictures after reload', async ({ onTestFinished }) => {
  const store = createBrowserStore(createStubIndexedDB().idb)
  const editor = createEditor()
  const saved = vi.spyOn(store, 'save')
  const saving = createAutosaveController(editor, { store })
  saving.markReady()
  const hash = editor.storeImage(new Uint8Array(MAX_IMPORT_BYTES))
  editor.graph.createNode('RECTANGLE', editor.state.currentPageId, { name: 'Cover', fills: [paint(hash)] })
  await saving.saveNow()
  expect(saving.state.status).toBe('saved')
  expect(saved.mock.lastCall![0].bytes.byteLength).toBeGreaterThan(MAX_IMPORT_BYTES)
  const id = saving.state.id!
  saving.dispose()
  editor.dispose()

  const reopened = createEditor()
  const loading = createAutosaveController(reopened, { store })
  onTestFinished(() => { loading.dispose(); reopened.dispose() })
  expect(await loading.restore(id)).toBe(true)
  expect(loading.state).toMatchObject({ phase: 'ready', status: 'saved', id })
  expect(reopened.graph.getChildren(reopened.state.currentPageId)).toMatchObject([{ name: 'Cover' }])
  expect(reopened.graph.images.get(hash)?.byteLength).toBe(MAX_IMPORT_BYTES)
})

test('rejects a file one byte over 100 MB before parsing and keeps the open design', async () => {
  vi.mocked(parseFigFile).mockClear()
  const editor = createEditor()
  const previous = editor.graph
  expect(MAX_IMPORT_BYTES).toBe(100 * 1024 * 1024)
  const buffer = new ArrayBuffer(MAX_IMPORT_BYTES + 1)
  await expect(openFigBytes(editor, buffer)).rejects.toThrow(FigTooLargeError)
  expect(parseFigFile).not.toHaveBeenCalled()
  expect(editor.graph).toBe(previous)

  // A short view of the same buffer should reach the parser.
  await expect(openFigBytes(editor, new Uint8Array(buffer, 0, 8))).rejects.toThrow()
  expect(parseFigFile).toHaveBeenCalledOnce()
})
