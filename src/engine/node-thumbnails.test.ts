import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { createCanvasKitRasterCodec } from '@open-pencil/core/io/formats/raster'
import { expect, test } from 'vitest'
import { renderTemplateThumbnail } from './node-thumbnails.ts'

test('rotated roots scale by their export bounds so thumbnails stay within 480 px', async () => {
  const { thumbnail } = await renderTemplateThumbnail('<Frame name="Rotated" w={400} h={400} rotate={45} bg="#123456" />')
  const image = createCanvasKitRasterCodec(await getCanvasKit()).decode(thumbnail)!
  expect(image.width).toBeLessThanOrEqual(480)
  expect(image.height).toBeLessThanOrEqual(480)
  expect(Math.max(image.width, image.height)).toBe(480)
})

test('a small transparent design gets white paper and at most double size for its JPG', async () => {
  const { picture } = await renderTemplateThumbnail('<Frame name="Transparent" w={80} h={60} />')
  const image = createCanvasKitRasterCodec(await getCanvasKit()).decode(picture)!
  expect([image.width, image.height]).toEqual([160, 120])
  expect([...image.data.slice(0, 4)]).toEqual([255, 255, 255, 255])
})
