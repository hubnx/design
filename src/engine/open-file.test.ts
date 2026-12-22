// @vitest-environment vue-client
import { createEditor } from '@open-pencil/core'
import { headlessRenderer } from '@open-pencil/core/io/formats/raster'
import { expect, test, vi } from 'vitest'
import { createDesignEditor, mountEditor } from '../../tests/helpers/mount-editor.ts'
import { JOBS } from '../jobs.ts'
import { openFigBytes, UnreadableFileError } from './document-io.ts'
import { readAsFig } from './open-file.ts'

function launch(search: string) {
  const editor = createEditor()
  const graph = editor.graph
  const page = graph.getPages()[0]!
  createDesignEditor.mockReturnValue({ editor, graph, page })
  const fit = vi.spyOn(editor, 'zoomToFit')
  return { ...mountEditor(search), fit, layers: () => graph.getChildren(page.id) }
}

test.each([
  { search: '?w=973&h=1', width: 973, height: 1 },
  ...JOBS.map(job => ({ search: '?job=' + job.slug, width: job.defaultWidth, height: job.defaultHeight })),
])('$search creates and fits exactly one sized frame on ready', ({ search, width, height }) => {
  const { ready, layers, fit } = launch(search)
  expect(layers()).toHaveLength(0)
  expect(fit).not.toHaveBeenCalled()
  ready()
  ready()
  expect(layers()).toMatchObject([{ type: 'FRAME', width, height }])
  expect(fit).toHaveBeenCalledTimes(1)
})

test.each(['', '?w=12&h=0', '?doc=abc&job=flyer'])('no frame for %s', search => {
  const { ready, layers, fit } = launch(search)
  ready()
  expect(layers()).toHaveLength(0)
  expect(fit).not.toHaveBeenCalled()
})

test('a failed canvas start reports the error without creating a frame', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const { failed, layers, error } = launch('?job=flyer')
  const failure = new Error('Canvas unavailable')
  failed(failure)
  await vi.waitFor(() => expect(error()).toContain(failure.message), { timeout: 10_000 })
  expect(log).toHaveBeenCalledWith('canvas-init-failed', failure)
  expect(layers()).toHaveLength(0)
})

// 3 × 2 px
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAEUlEQVR42mP4z8DwH4YZkDkAm34L9Q9fJiIAAAAASUVORK5CYII='), c => c.charCodeAt(0))
const svg = (inside: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80">${inside}</svg>`

async function openDesign() {
  const editor = createEditor()
  vi.spyOn(editor, 'renderer', 'get').mockReturnValue(await headlessRenderer())
  editor.select([editor.createShape('RECTANGLE', 0, 0, 10, 10)])
  const now = () => ({
    graph: editor.graph, layers: [...editor.graph.nodes.keys()], pictures: editor.graph.images.size,
    selected: [...editor.state.selectedIds], undo: editor.undo.peekUndo(), redo: editor.undo.canRedo,
  })
  const before = now()
  return { editor, expectUntouched: () => expect(now()).toEqual(before) }
}

test.each([
  { name: 'Cover.PNG', content: PNG, size: { width: 3, height: 2 }, pictures: [PNG] },
  { name: 'Mark.svg', content: svg('<rect width="120" height="80" fill="#b4470a"/>'), size: { width: 120, height: 80 }, pictures: [] },
])('$name is read as a design of its own, holding only itself', async ({ name, content, size, pictures }) => {
  const { editor, expectUntouched } = await openDesign()
  const opened = createEditor()
  const { bytes, outside } = await readAsFig(editor, new File([content], name))
  // None of these pictures came from another program's file.
  expect(outside).toEqual([])
  await openFigBytes(opened, bytes, { outside })
  expect(opened.graph.getChildren(opened.state.currentPageId)).toEqual([expect.objectContaining(size)])
  expect([...opened.graph.images.values()]).toEqual(pictures)
  expectUntouched()
})

test.each([
  ['broken.svg', '<svg'], ['blank.svg', svg('')], ['broken.png', 'PNG'], ['empty.png', ''], ['notes.txt', 'Hello'],
])('%s can’t be read, and the open design keeps its layers, Undo and selection', async (name, content) => {
  const { editor, expectUntouched } = await openDesign()
  await expect(readAsFig(editor, new File([content], name))).rejects.toBeInstanceOf(UnreadableFileError)
  expectUntouched()
})
