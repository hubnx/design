// @vitest-environment vue-client
import { expect, test, vi } from 'vitest'
import { createDesignEditor, load, mountEditor } from '../../tests/helpers/mount-editor.ts'

const editor = { zoomToFit: vi.fn(), dispose: vi.fn() }
createDesignEditor.mockReturnValue({ editor, page: { id: 'page' }, graph: {} })

test.each([
  { id: 'flyer/bake-sale-flyer', renders: 1 },
  { id: 'flyer/missing', renders: 0, error: 'Template not found' },
  { id: 'flyer/bake-sale', renders: 1, error: 'Couldn’t open' },
])('opening $id waits for the canvas and fits only a successful render', async ({ id, renders, error }) => {
  vi.clearAllMocks()
  const { ready, error: message } = mountEditor('?template=' + id)
  if (renders && error) {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    load.mockRejectedValueOnce(new Error('Bad JSX'))
  }
  expect(load).not.toHaveBeenCalled()
  ready()
  await vi.waitFor(() => {
    if (error) expect(message()).toContain(error)
    else expect(editor.zoomToFit).toHaveBeenCalledTimes(1)
  })
  expect(load).toHaveBeenCalledTimes(renders)
  if (error) expect(editor.zoomToFit).not.toHaveBeenCalled()
})
