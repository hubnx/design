import { createEditor } from '@open-pencil/core'
import { exportFigFile, isFigPagePending, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { SceneGraph } from '@open-pencil/scene-graph'
import { imageSize } from '@open-pencil/scene-graph/images'
import { layerImageHashes } from '@open-pencil/scene-graph/transfer'
import { PNG } from 'pngjs'
import { expect, test, vi } from 'vitest'
import { createAutosaveController } from '../storage/autosave.ts'
import { createBrowserStore } from '../storage/browser-store.ts'
import { createStubIndexedDB } from '../storage/stub-idb.ts'
import { openFigBytes } from './document-io.ts'
import { measureLayerMemory } from './memory-budget.ts'
import { FigTooLargeError, MAX_IMPORT_BYTES, MEMORY_BUDGET_BYTES, measureDocumentMemory } from './index.ts'

vi.mock('@open-pencil/core/io/formats/fig', { spy: true })
vi.mock('@open-pencil/scene-graph/images', { spy: true })
vi.mock('@open-pencil/scene-graph/transfer', { spy: true })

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
  const sizes = hashes.map((hash, index) => graph.images.get(hash)!.byteLength + 200 * (index + 1))
  expect(measureLayerMemory(graph).map(row => [row.type, row.bytes])).toEqual([
    ['RECTANGLE', 1024 + sizes[0]! + sizes[2]! + sizes[3]!],
    ['TEXT', 1024 + sizes[1]! + sizes[4]!],
    ['VECTOR', 1024 + sizes[5]!],
  ])
})

test('ranks nested groups above the biggest picture and breaks component and instance ties in page order', () => {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]!
  const other = graph.addPage('Back')
  const small = png(40, 40)
  const big = png(50, 50)
  graph.images.set('a', small)
  graph.images.set('b', small)
  graph.images.set('big', big)
  const frame = graph.createNode('FRAME', page.id, { name: 'Cover' })
  const group = graph.createNode('GROUP', frame.id, { name: 'Gallery', visible: false })
  for (const hash of ['a', 'b']) graph.createNode('RECTANGLE', group.id, { fills: [paint(hash)] })
  const photo = graph.createNode('RECTANGLE', frame.id, { name: 'Portrait', fills: [paint('big')] })
  const master = graph.createNode('COMPONENT', frame.id, { name: 'Card', fills: [paint('a')] })
  graph.createNode('TEXT', master.id, { visible: false })
  const copy = graph.createInstance(master.id, other.id, { name: 'Card' })!
  graph.createNode('RECTANGLE', page.id, { internalOnly: true, fills: [paint('big')] })
  const before = structuredClone({ nodes: graph.nodes, images: graph.images })
  const one = small.byteLength + 40 * 40 * 4
  const largest = big.byteLength + 50 * 50 * 4
  expect(measureLayerMemory(graph)).toEqual([
    { id: frame.id, name: 'Cover', type: 'FRAME', pageName: page.name, parentName: page.name, bytes: 7 * 1024 + 2 * one + largest, nodeCount: 7 },
    { id: group.id, name: 'Gallery', type: 'GROUP', pageName: page.name, parentName: 'Cover', bytes: 3 * 1024 + 2 * one, nodeCount: 3 },
    { id: photo.id, name: 'Portrait', type: 'RECTANGLE', pageName: page.name, parentName: 'Cover', bytes: 1024 + largest, nodeCount: 1 },
    { id: master.id, name: 'Card', type: 'COMPONENT', pageName: page.name, parentName: 'Cover', bytes: 2048 + one, nodeCount: 2 },
    { id: copy.id, name: 'Card', type: 'INSTANCE', pageName: 'Back', parentName: 'Back', bytes: 2048 + one, nodeCount: 2 },
  ])
  expect(measureDocumentMemory(graph).totalBytes).toBe(graph.nodes.size * 1024 + 2 * one + largest)
  expect({ nodes: graph.nodes, images: graph.images }).toEqual(before)
})

test('counts a shared picture once per branch, ignores missing bytes and leaves deleted pictures for Undo', () => {
  const editor = createEditor()
  const { graph, state: { currentPageId: page } } = editor
  const shared = png(30, 10)
  const bytes = shared.byteLength + 1200
  graph.images.set('shared', shared)
  graph.images.set('deleted', png(100, 100))
  const removed = graph.createNode('RECTANGLE', page, { fills: [paint('deleted')] })
  const left = graph.createNode('GROUP', page)
  const first = graph.createNode('RECTANGLE', left.id, { fills: [paint('shared')] })
  const second = graph.createNode('RECTANGLE', left.id, { fills: [paint('shared'), paint('missing')] })
  const right = graph.createNode('GROUP', page, { fills: [paint('shared')] })
  const text = graph.createNode('TEXT', right.id)
  expect(measureDocumentMemory(graph).largestImages[0]!.hash).toBe('deleted')
  editor.select([removed.id])
  editor.deleteSelected()
  expect(graph.images.has('deleted')).toBe(true)
  expect(measureLayerMemory(graph).map(row => [row.id, row.nodeCount, row.bytes])).toEqual([
    [left.id, 3, 3072 + bytes], [right.id, 2, 2048 + bytes], [first.id, 1, 1024 + bytes],
    [second.id, 1, 1024 + bytes], [text.id, 1, 1024],
  ])
  expect(measureDocumentMemory(graph).totalBytes).toBe(graph.nodes.size * 1024 + bytes)
  editor.undoAction()
  expect(measureLayerMemory(graph)[0]!.id).toBe(removed.id)
})

test.each(['wide', 'deep'])('visits each layer once and reads each header once in a %s tree', shape => {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]!
  const root = graph.createNode('FRAME', page.id)
  const count = 12_000
  const picture = png(2, 3)
  let parent = root
  for (let index = 0; index < count; index++) {
    const hash = String(index)
    graph.images.set(hash, picture)
    const node = graph.createNode('FRAME', parent.id, { fills: [paint(hash), paint('0')] })
    if (shape === 'deep') parent = node
  }
  vi.mocked(imageSize).mockClear()
  vi.mocked(layerImageHashes).mockClear()
  const reads = vi.spyOn(graph, 'getNode')
  const rows = measureLayerMemory(graph)
  expect(rows[0]).toMatchObject({ id: root.id, nodeCount: count + 1, bytes: (count + 1) * 1024 + count * (picture.byteLength + 24) })
  expect(rows).toHaveLength(5)
  expect(layerImageHashes).toHaveBeenCalledTimes(count + 1)
  expect(reads).toHaveBeenCalledTimes(count + 1)
  expect(imageSize).toHaveBeenCalledTimes(count)
})

test('an instance can bring its master into memory without loading the master’s page', async () => {
  const source = new SceneGraph()
  const master = source.createNode('COMPONENT', source.addPage('Library').id, { name: 'Symbol' })
  source.createNode('RECTANGLE', master.id, { name: 'Shape' })
  source.createInstance(master.id, source.getPages()[0]!.id)
  const editor = createEditor()
  await openFigBytes(editor, await exportFigFile(source))
  const library = editor.graph.getPages()[1]!
  expect(isFigPagePending(editor.graph, library.id)).toBe(true)
  expect(editor.graph.getChildren(library.id)).toMatchObject([{ type: 'COMPONENT' }])
  expect(measureLayerMemory(editor.graph).map(row => [row.type, row.nodeCount])).toEqual([['INSTANCE', 2], ['RECTANGLE', 1]])
  expect(isFigPagePending(editor.graph, library.id)).toBe(true)
})

test('ranking a local .fig leaves the other pages pending', async () => {
  const source = new SceneGraph()
  source.createNode('FRAME', source.getPages()[0]!.id, { name: 'Loaded' })
  source.createNode('FRAME', source.addPage('Later').id, { name: 'Pending' })
  const editor = createEditor()
  expect(await openFigBytes(editor, await exportFigFile(source))).toBe(true)
  const other = editor.graph.getPages()[1]!
  expect(isFigPagePending(editor.graph, other.id)).toBe(true)
  expect(measureLayerMemory(editor.graph).map(row => row.name)).toEqual(['Loaded'])
  expect(isFigPagePending(editor.graph, other.id)).toBe(true)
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
