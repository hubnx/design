import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { createCanvasKitRasterCodec } from '@open-pencil/core/io/formats/raster'
import { expect, test } from 'vitest'
import { renderTemplateThumbnail } from './node-thumbnails.ts'

test('rotated roots scale by their export bounds so thumbnails stay within 480 px', async () => {
  const bytes = await renderTemplateThumbnail('<Frame name="Rotated" w={400} h={400} rotate={45} bg="#123456" />')
  const image = createCanvasKitRasterCodec(await getCanvasKit()).decode(bytes)!
  expect(image.width).toBeLessThanOrEqual(480)
  expect(image.height).toBeLessThanOrEqual(480)
  expect(Math.max(image.width, image.height)).toBe(480)
})
