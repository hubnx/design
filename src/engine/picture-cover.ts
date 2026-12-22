// Whether a picture hides every fill under it in its layer, so that Easy view offers only fills a person can see.
import type { Fill, SceneNode } from '@open-pencil/scene-graph'
import { imageFillMatrix, imageHeader } from '@open-pencil/scene-graph/images'
import Matrix from '@open-pencil/scene-graph/matrix'

// By the file's header: a PNG or WebP that stores transparency counts as see-through, whatever its pixels hold.
function storesTransparency(bytes: Uint8Array, type: string) {
  const name = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (type === 'image/jpeg') return false
  if (type === 'image/webp') return name(12) !== 'VP8 ' && Boolean(bytes[name(12) === 'VP8X' ? 20 : 24]! & 0x10)
  if (type !== 'image/png' || bytes[25]! > 3) return true
  // Without room for it in every pixel, a tRNS chunk before the pixels can still name colours that are clear.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let at = 33; at + 8 <= bytes.length && name(at + 4) !== 'IDAT'; at += 12 + view.getUint32(at)) {
    if (name(at + 4) === 'tRNS') return true
  }
  return false
}

export function pictureCovers(fill: Fill, { width, height }: SceneNode, bytes: Uint8Array | undefined) {
  const header = bytes && imageHeader(bytes)
  if (!header || storesTransparency(bytes, header.type)) return false
  if (fill.imageScaleMode === 'TILE') return true
  const onItsSide = (header.orientation ?? 1) > 4
  const [across, down] = onItsSide ? [header.height, header.width] : [header.width, header.height]
  const toPicture = Matrix.invert(imageFillMatrix(fill, { width, height }, across, down))
  // Half a pixel in from the layer's corners, as a picture in the layer's own shape rarely ends on a whole one.
  const [right, bottom] = [width - 0.5, height - 0.5]
  const corners = toPicture && Matrix.mapPoints(toPicture, [0.5, 0.5, right, 0.5, right, bottom, 0.5, bottom])
  return Boolean(corners?.every((value, index) => value >= 0 && value <= (index % 2 ? down : across)))
}
