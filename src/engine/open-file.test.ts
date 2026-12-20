// @vitest-environment vue-client
import { createEditor } from '@open-pencil/core'
import { expect, test, vi } from 'vitest'
import { createDesignEditor, mountEditor } from '../../tests/helpers/mount-editor.ts'
import { JOBS } from '../jobs.ts'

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
