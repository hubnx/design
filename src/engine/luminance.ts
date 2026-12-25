import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { createCanvasKitRasterCodec, type RGBAImage } from '@open-pencil/core/io/formats/raster'

const TARGET_WIDTH = 480
const TARGET_HEIGHT = 270
const TARGET_PIXELS = TARGET_WIDTH * TARGET_HEIGHT
const P5_INDEX = Math.ceil((5 * TARGET_PIXELS) / 100) - 1
const P95_INDEX = Math.ceil((95 * TARGET_PIXELS) / 100) - 1

const UNREADABLE_MESSAGE = "Can't read this picture. Use a PNG, JPEG or WebP."
const SVG_MESSAGE = "Can't measure an SVG picture here. SVG backgrounds are measured from their own colours."

// WCAG 2.x relative luminance linearisation for 8-bit sRGB channels.
const SRGB_TO_LINEAR = Float64Array.from({ length: 256 }, (_, value) => {
  const channel = value / 255
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
})

const utf8 = new TextDecoder('utf-8', { fatal: false })
const XML_PROLOG_TOKEN = /<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?\s*>|\s+/iy
const SVG_OPEN_TAG = /<svg(?=[\s/>:]|$)/iy

function startsWithTag(bytes: Uint8Array): boolean {
  let i = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0
  while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d)) {
    i++
  }
  return i < bytes.length && bytes[i] === 0x3c
}

function isSvgBytes(bytes: Uint8Array): boolean {
  if (!startsWithTag(bytes)) return false
  const text = utf8.decode(bytes)
  let index = text.startsWith('\uFEFF') ? 1 : 0
  while (index < text.length) {
    XML_PROLOG_TOKEN.lastIndex = index
    const match = XML_PROLOG_TOKEN.exec(text)
    if (!match) break
    index = XML_PROLOG_TOKEN.lastIndex
  }
  SVG_OPEN_TAG.lastIndex = index
  return SVG_OPEN_TAG.test(text)
}

function parseHexColor(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff]
}

function measureLuminances(image: RGBAImage, backgroundHex: string): Float64Array {
  const { width: srcWidth, height: srcHeight, data } = image
  const [bgR, bgG, bgB] = parseHexColor(backgroundHex)
  const scale = Math.max(TARGET_WIDTH / srcWidth, TARGET_HEIGHT / srcHeight)
  const step = 1 / scale
  const offsetX = (srcWidth - TARGET_WIDTH * step) / 2
  const offsetY = (srcHeight - TARGET_HEIGHT * step) / 2

  const luminances = new Float64Array(TARGET_PIXELS)
  let out = 0

  for (let ty = 0; ty < TARGET_HEIGHT; ty++) {
    const sy0 = Math.max(0, offsetY + ty * step)
    const sy1 = Math.min(srcHeight, offsetY + (ty + 1) * step)
    const yStart = Math.min(srcHeight - 1, Math.floor(sy0))
    const yEnd = Math.min(srcHeight, Math.max(yStart + 1, Math.ceil(sy1)))

    for (let tx = 0; tx < TARGET_WIDTH; tx++) {
      const sx0 = Math.max(0, offsetX + tx * step)
      const sx1 = Math.min(srcWidth, offsetX + (tx + 1) * step)
      const xStart = Math.min(srcWidth - 1, Math.floor(sx0))
      const xEnd = Math.min(srcWidth, Math.max(xStart + 1, Math.ceil(sx1)))

      let rSum = 0
      let gSum = 0
      let bSum = 0
      let weightSum = 0

      // Composite each source pixel over backgroundHex before box-averaging so transparent
      // pixels never bleed their hidden RGB values into neighbouring opaque edges.
      for (let sy = yStart; sy < yEnd; sy++) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0)
        const rowOffset = sy * srcWidth * 4
        let rowR = 0
        let rowG = 0
        let rowB = 0
        let rowWeight = 0

        for (let sx = xStart; sx < xEnd; sx++) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0)
          const i = rowOffset + sx * 4
          const alpha = data[i + 3]
          const invAlpha = 255 - alpha
          rowR += (data[i] * alpha + bgR * invAlpha) * wx
          rowG += (data[i + 1] * alpha + bgG * invAlpha) * wx
          rowB += (data[i + 2] * alpha + bgB * invAlpha) * wx
          rowWeight += wx
        }

        rSum += rowR * wy
        gSum += rowG * wy
        bSum += rowB * wy
        weightSum += rowWeight * wy
      }

      const scaleToByte = 1 / (255 * weightSum)
      const r = Math.min(255, Math.max(0, Math.round(rSum * scaleToByte)))
      const g = Math.min(255, Math.max(0, Math.round(gSum * scaleToByte)))
      const b = Math.min(255, Math.max(0, Math.round(bSum * scaleToByte)))
      luminances[out++] = 0.2126 * SRGB_TO_LINEAR[r] + 0.7152 * SRGB_TO_LINEAR[g] + 0.0722 * SRGB_TO_LINEAR[b]
    }
  }

  return luminances
}

export async function pictureLuminancePercentiles(
  bytes: Uint8Array,
  backgroundHex: string,
): Promise<{ p5: number; p95: number }> {
  if (isSvgBytes(bytes)) throw new Error(SVG_MESSAGE)

  const codec = createCanvasKitRasterCodec(await getCanvasKit())
  const image = codec.decode(bytes)
  if (!image || image.width <= 0 || image.height <= 0) throw new Error(UNREADABLE_MESSAGE)

  const luminances = measureLuminances(image, backgroundHex)
  luminances.sort()
  return { p5: luminances[P5_INDEX], p95: luminances[P95_INDEX] }
}
