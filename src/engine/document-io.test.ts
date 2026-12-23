// Rule: serializeDocument and openFigBytes round-trip .fig files and leave the open editor untouched on empty or corrupt bytes.
import { createEditor, type Editor } from '@open-pencil/core'
import { computeAllLayouts } from '@open-pencil/core/layout'
import { afterEach, expect, test, vi } from 'vitest'
import { endEdits, keepOpenPath, keepOpenText, openFigBytes, serializeDocument, UnreadableFileError } from './document-io.ts'

afterEach(() => vi.restoreAllMocks())

/** An editor whose text can be typed into without a canvas to draw on. */
function typingEditor() {
  const editor = createEditor()
  const [kit, renderer] = [{}, {}] as Parameters<typeof editor.setCanvasKit>
  editor.setCanvasKit(kit, renderer)
  editor.removeCanvasRenderer(renderer)
  return editor
}

test('an active text session ends on the old graph before a same-id layer is opened', async () => {
  const editor = typingEditor()
  const layer = editor.graph.createNode('TEXT', editor.state.currentPageId, { text: 'On disk' })
  const bytes = await serializeDocument(editor)
  editor.startTextEditing(layer.id)
  editor.textEditor!.selectAll()
  editor.textEditor!.insert('In progress', layer)

  await openFigBytes(editor, bytes)
  expect(editor.state.editingTextId).toBeNull()
  expect(layer.text).toBe('In progress')
  editor.commitTextEdit()
  expect(editor.graph.getNode(layer.id)?.text).toBe('On disk')
})

test.each([
  ['shows a variable', 1, (editor: Editor) => {
    const { graph, state } = editor
    const word = graph.createVariable('Word', 'STRING', graph.createCollection('Brand').id, 'Before')
    const text = graph.createNode('TEXT', state.currentPageId, { name: 'Words', text: 'Before' })
    editor.bindVariable(text.id, 'text', word.id)
    editor.undo.clear()
    return text
  }],
  ['is in a copy of a component', 1, ({ graph, state }: Editor) => {
    const component = graph.createNode('COMPONENT', state.currentPageId, { name: 'Card', width: 200, height: 80 })
    graph.createNode('TEXT', component.id, { name: 'Words', text: 'Before' })
    return graph.getChildren(graph.createInstance(component.id, state.currentPageId)!.id)[0]!
  }],
  ['is plain', 0, ({ graph, state }: Editor) => graph.createNode('TEXT', state.currentPageId, { name: 'Words', text: 'Before' })],
] as const)('a file made while text that %s is being typed has the new words, and the typing goes on', async (_, steps, make) => {
  const editor = typingEditor()
  const text = make(editor)
  const saved = async () => {
    keepOpenText(editor)
    const opened = createEditor()
    await openFigBytes(opened, await serializeDocument(editor))
    return [...opened.graph.nodes.values()].filter(node => node.name === 'Words').map(node => node.text)
  }
  const type = (words: string) => {
    editor.textEditor!.insert(words, text)
    editor.updateTextEditNode(text.id, { text: editor.textEditor!.state!.text })
  }
  editor.startTextEditing(text.id)
  editor.textEditor!.selectAll()
  type('After')
  expect(await saved()).toContain('After')
  expect(editor.state.editingTextId).toBe(text.id)
  type(' all')
  expect(await saved()).toContain('After all')
  editor.commitTextEdit()
  expect(text.text).toBe('After all')
  // Only text whose words come from elsewhere takes a step for each file; the rest is one step when it is done.
  editor.undoAction()
  expect(text.text).toBe(steps ? 'After' : 'Before')
})

test('serializeDocument and openFigBytes round-trip a design, release old resources and fit the view', async () => {
  const source = createEditor()
  source.state.documentName = 'Bake Sale'
  const frame = source.graph.createNode('FRAME', source.state.currentPageId, { name: 'Flyer', width: 816, height: 1056 })
  source.graph.createNode('TEXT', frame.id, { name: 'Headline', text: 'Saturday 10am', width: 400, height: 60 })

  const bytes = await serializeDocument(source)
  expect(bytes).toBeInstanceOf(Uint8Array)
  expect(bytes.byteLength).toBeGreaterThan(0)

  const target = createEditor()
  const originalGraph = target.graph
  const replace = vi.spyOn(target, 'replaceGraph')
  const release = vi.spyOn(target, 'releaseGraphResources')
  const fit = vi.spyOn(target, 'zoomToFit')

  // Wrap in a subarray with a non-zero byteOffset to verify slice handling.
  const padded = new Uint8Array(bytes.byteLength + 8)
  padded.set(bytes, 4)
  // With nothing in progress the open design isn't marked as changed: Open would save it once more for nothing.
  const before = target.state.sceneVersion
  endEdits(target)
  expect(target.state.sceneVersion).toBe(before)
  await openFigBytes(target, padded.subarray(4, 4 + bytes.byteLength))

  expect(replace).toHaveBeenCalledTimes(1)
  expect(release).toHaveBeenCalledWith(originalGraph)
  expect(fit).toHaveBeenCalledTimes(1)
  expect(target.graph).not.toBe(originalGraph)
  const nodes = [...target.graph.nodes.values()]
  expect(nodes.some((node) => node.name === 'Flyer')).toBe(true)
  expect(nodes.some((node) => node.text === 'Saturday 10am')).toBe(true)
})

test.each([
  ['empty bytes', new Uint8Array(0)],
  ['corrupt bytes', new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7])],
  ['truncated header', new TextEncoder().encode('fig-kiwi-broken')],
])('openFigBytes throws on %s and leaves the editor untouched', async (_, badBytes) => {
  const editor = createEditor()
  const existing = editor.graph.createNode('FRAME', editor.state.currentPageId, { name: 'Keep Me', width: 200, height: 200 })
  const originalGraph = editor.graph
  const replace = vi.spyOn(editor, 'replaceGraph')
  const release = vi.spyOn(editor, 'releaseGraphResources')
  const fit = vi.spyOn(editor, 'zoomToFit')

  await expect(openFigBytes(editor, badBytes)).rejects.toThrow(UnreadableFileError)

  expect(editor.graph).toBe(originalGraph)
  expect(editor.graph.getNode(existing.id)?.name).toBe('Keep Me')
  expect(replace).not.toHaveBeenCalled()
  expect(release).not.toHaveBeenCalled()
  expect(fit).not.toHaveBeenCalled()
})

test('an edited path ends in one Undo step, and stays open while it can’t be kept', () => {
  const editor = createEditor()
  editor.setTool('PEN')
  for (let at = 0; at < 5; at++) editor.penAddVertex(at * 33.37 + 0.1, at % 2 * 41.3 + 0.7)
  editor.penCommit(false)
  const path = editor.getSelectedNode()!
  editor.updateNode(path.id, { rotation: 33.3, x: 10.1, y: 1234.7 })
  editor.enterNodeEditMode(path.id)
  editor.nodeEditSelectVertex(0, false)
  editor.nodeEditDeleteSelected()
  vi.spyOn(editor, 'commitNodeEditChanges').mockImplementationOnce(() => {})
  expect(() => endEdits(editor)).toThrow()
  expect(editor.state.nodeEditState?.vertices).toHaveLength(4)

  endEdits(editor)
  expect(editor.state.nodeEditState).toBeNull()
  expect(editor.graph.getNode(path.id)?.vectorNetwork?.vertices).toHaveLength(4)
  const steps = Array.from({ length: 3 }, () => { const step = editor.undo.peekUndo()?.label; editor.undoAction(); return step })
  expect(steps).toEqual(['Leave path', 'Edit vector', 'Enter path'])
})

// Every template lays its layers out, so a logo's mark moves as soon as one of its points does.
test('a changed path that its frame’s layout then moves is kept, and stays open where its layer is', () => {
  const editor = createEditor()
  const { graph } = editor
  const page = editor.state.currentPageId
  const frame = graph.createNode('FRAME', page, {
    x: 0, y: 0, width: 300, height: 300, layoutMode: 'VERTICAL', primaryAxisAlign: 'CENTER', counterAxisAlign: 'CENTER',
  })
  editor.setTool('PEN')
  for (const [x, y] of [[0, 0], [40, 40], [80, 0]] as const) editor.penAddVertex(x, y)
  editor.penCommit(false)
  const { id } = editor.getSelectedNode()!
  graph.reparentNode(id, frame.id)
  computeAllLayouts(graph, page)
  expect(graph.getNode(id)).toMatchObject({ x: 110, y: 130 })
  editor.enterNodeEditMode(id)
  editor.state.nodeEditState!.vertices[1]!.y += 60

  keepOpenPath(editor)
  expect(graph.getNode(id)).toMatchObject({ y: 100, height: 100 })
  expect(editor.state.nodeEditState!.vertices.map(({ x, y }) => [x, y])).toEqual([[110, 100], [150, 200], [190, 100]])
  endEdits(editor)
  expect(editor.state.nodeEditState).toBeNull()
  expect(graph.getNode(id)).toMatchObject({ x: 110, y: 100, height: 100 })
  editor.undoAction(); editor.undoAction()
  expect(graph.getNode(id)).toMatchObject({ y: 130, height: 40 })
})

// OpenPencil 0.18.0 keeps a path without the colours of its parts. A file made then would lack what the canvas still shows.
test('a path whose parts lose their colours as it is kept doesn’t count as kept, also where its frame’s layout moves it', () => {
  const editor = createEditor()
  const { graph } = editor
  const page = editor.state.currentPageId
  const frame = graph.createNode('FRAME', page, { width: 300, height: 300, layoutMode: 'VERTICAL', primaryAxisAlign: 'CENTER' })
  const corners = [[0, 0], [40, 40], [80, 0]].map(([x, y]) => ({ x: x!, y: y! }))
  const segments = corners.map((_, start) => ({ start, end: (start + 1) % 3, tangentStart: { x: 0, y: 0 }, tangentEnd: { x: 0, y: 0 } }))
  const red = { type: 'SOLID', visible: true, opacity: 1, color: { r: 1, g: 0, b: 0, a: 1 } } as const
  const { id } = graph.createNode('VECTOR', frame.id, {
    width: 80, height: 40, vectorNetwork: { vertices: corners, segments, regions: [{ windingRule: 'NONZERO', loops: [[0, 1, 2]], fills: [red] }] },
  })
  computeAllLayouts(graph, page)
  editor.enterNodeEditMode(id)
  editor.state.nodeEditState!.vertices[1]!.y += 60
  expect(() => keepOpenPath(editor)).toThrow()
  expect(editor.state.nodeEditState!.regions[0]!.fills).toEqual([red])
})

test.each([
  { edit: 'a run of nudges', make: (editor: Editor, id: string) => { editor.select([id]); editor.nudgeSelected(5, 0) }, kept: { x: 15, layers: 1 } },
  { edit: 'a path being drawn', make: (editor: Editor) => {
    editor.setTool('PEN'); editor.penAddVertex(0, 0); editor.penAddVertex(40, 40)
  }, kept: { x: 10, layers: 2 } },
])('$edit ends on the design it was made in, before another opens', async ({ make, kept }) => {
  const editor = createEditor()
  const page = editor.state.currentPageId
  const layer = editor.graph.createNode('RECTANGLE', page, { x: 100, width: 20, height: 20 })
  const bytes = await serializeDocument(editor)
  const old = editor.graph
  old.updateNode(layer.id, { x: 10 })
  make(editor, layer.id)
  endEdits(editor)
  expect({ x: old.getNode(layer.id)!.x, layers: old.getChildren(page).length }).toEqual(kept)
  await openFigBytes(editor, bytes)
  // The engine records a nudge 300 ms after the last key, on whichever design is open by then: Undo would move its layer.
  await new Promise(resolve => setTimeout(resolve, 400))
  expect(editor.undo.canUndo).toBe(false)
  expect(editor.graph.getNode(layer.id)?.x).toBe(100)
})

test('a stroke the app ends goes into the frame that holds all of it, as one let go does', () => {
  const editor = createEditor()
  const page = editor.state.currentPageId
  const outer = editor.graph.createNode('FRAME', page, { x: 100, width: 300, height: 300 })
  const inner = editor.graph.createNode('FRAME', outer.id, { x: 20, y: 20, width: 80, height: 80, rotation: 10 })
  const stroke = (...points: [number, number][]) => {
    editor.pencilBegin(...points[0]!)
    for (const point of points.slice(1)) editor.pencilAddPoint(...point)
    endEdits(editor)
    return [...editor.graph.nodes.values()].filter(node => node.type === 'VECTOR').at(-1)!.parentId
  }
  expect(stroke([140, 40], [170, 70], [180, 50])).toBe(inner.id)
  expect(stroke([140, 40], [300, 200], [350, 100])).toBe(outer.id)
  expect(stroke([140, 40], [300, 200], [450, 100])).toBe(page)
})
