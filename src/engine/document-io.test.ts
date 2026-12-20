// Rule: serializeDocument and openFigBytes round-trip .fig files and leave the open editor untouched on empty or corrupt bytes.
import { createEditor } from '@open-pencil/core'
import { afterEach, expect, test, vi } from 'vitest'
import { openFigBytes, serializeDocument } from './document-io.ts'

afterEach(() => vi.restoreAllMocks())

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

  await expect(openFigBytes(editor, badBytes)).rejects.toThrow()

  expect(editor.graph).toBe(originalGraph)
  expect(editor.graph.getNode(existing.id)?.name).toBe('Keep Me')
  expect(replace).not.toHaveBeenCalled()
  expect(release).not.toHaveBeenCalled()
  expect(fit).not.toHaveBeenCalled()
})
