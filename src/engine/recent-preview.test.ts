import { createCanvasKitRasterCodec, withHeadlessExport } from '@open-pencil/core/io/formats/raster'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { expect, test, vi } from 'vitest'
import { createDesignEditor } from './index.ts'

test('Recent contains the current design in 240 by 180, without a placeholder or a reused picture', async () => {
  const { recentPreview } = await import('./recent-preview.ts')
  await withHeadlessExport(async (renderer, kit) => {
    const { editor, graph, page } = createDesignEditor()
    try {
      expect(recentPreview(editor)).toBeNull()
      editor.setCanvasKit(kit, renderer)
      expect(recentPreview(editor)).toBeNull()
      const frame = graph.createNode('FRAME', page.id, { width: 800, height: 400, fills: [colorToFill('#ff0000')] })
      const decode = () => createCanvasKitRasterCodec(kit).decode(recentPreview(editor)!)!
      const red = decode()
      expect([red.width, red.height, ...red.data.slice(0, 3)]).toEqual([240, 120, 255, 0, 0])
      graph.updateNode(frame.id, { width: 200, fills: [colorToFill('#0000ff')] })
      const blue = decode()
      expect([blue.width, blue.height, ...blue.data.slice(0, 3)]).toEqual([90, 180, 0, 0, 255])
      const failed = vi.spyOn(renderer, 'withoutTextEdit').mockImplementationOnce(() => { throw new Error('private') })
      const log = vi.spyOn(console, 'error').mockImplementation(() => {})
      expect(recentPreview(editor)).toBeNull()
      expect(log.mock.calls).toEqual([['design.preview.capture_failed']])
      failed.mockRestore()
      log.mockRestore()
    } finally {
      editor.removeCanvasRenderer(renderer)
      editor.dispose()
    }
  })
})
