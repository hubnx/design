// Rule: serializeDocument and openFigBytes round-trip .fig files and leave the open editor untouched on empty or corrupt bytes.
import { createEditor, type Editor } from '@open-pencil/core'
import { afterEach, expect, test, vi } from 'vitest'
import { openFigBytes, serializeDocument, UnreadableFileError } from './document-io.ts'

afterEach(() => vi.restoreAllMocks())

test('an active text session ends on the old graph before a same-id layer is opened', async () => {
  const editor = createEditor()
  const [kit, renderer] = [{}, {}] as Parameters<typeof editor.setCanvasKit>
  editor.setCanvasKit(kit, renderer)
  editor.removeCanvasRenderer(renderer)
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
  // With nothing in progress the open design isn't marked as changed, or the last save would never settle.
  const before = target.state.sceneVersion
  let atLastSave: number | undefined
  await openFigBytes(target, padded.subarray(4, 4 + bytes.byteLength), {
    savePending: () => { atLastSave = target.state.sceneVersion; return undefined },
  })
  expect(atLastSave).toBe(before)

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

test.each([
  { edit: 'a run of nudges', make: (editor: Editor, id: string) => { editor.select([id]); editor.nudgeSelected(5, 0) }, kept: { x: 15, layers: 1 } },
  { edit: 'a path being drawn', make: (editor: Editor) => {
    editor.setTool('PEN'); editor.penAddVertex(0, 0); editor.penAddVertex(40, 40)
  }, kept: { x: 10, layers: 2 } },
])('$edit ends on the design it was made in, before the last save and the swap', async ({ make, kept }) => {
  const editor = createEditor()
  const page = editor.state.currentPageId
  const layer = editor.graph.createNode('RECTANGLE', page, { x: 100, width: 20, height: 20 })
  const bytes = await serializeDocument(editor)
  const old = editor.graph
  old.updateNode(layer.id, { x: 10 })
  make(editor, layer.id)
  let atLastSave: unknown
  await openFigBytes(editor, bytes, {
    savePending: () => { atLastSave = { x: old.getNode(layer.id)!.x, layers: old.getChildren(page).length }; return undefined },
  })
  expect(atLastSave).toEqual(kept)
  // The engine records a nudge 300 ms after the last key, on whichever design is open by then: Undo would move its layer.
  await new Promise(resolve => setTimeout(resolve, 400))
  expect(editor.undo.canUndo).toBe(false)
  expect(editor.graph.getNode(layer.id)?.x).toBe(100)
})
