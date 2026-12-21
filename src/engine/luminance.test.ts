import { beforeAll, expect, test } from 'vitest'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { createCanvasKitRasterCodec, reencodeImage, type RasterCodec } from '@open-pencil/core/io/formats/raster'
import { pictureLuminancePercentiles } from './index.ts'

let ck: Awaited<ReturnType<typeof getCanvasKit>>
let codec: RasterCodec

beforeAll(async () => {
  ck = await getCanvasKit()
  codec = createCanvasKitRasterCodec(ck)
})

function makePng(
  width: number,
  height: number,
  pixelAt: (x: number, y: number) => [number, number, number, number],
): Uint8Array {
  const data = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixelAt(x, y)
      const i = (y * width + x) * 4
      data[i] = r
      data[i + 1] = g
      data[i + 2] = b
      data[i + 3] = a
    }
  }
  const png = codec.encodePNG({ width, height, data })
  if (!png) throw new Error('Failed to encode test PNG')
  return png
}

function flatPng(width: number, height: number, rgba: [number, number, number, number]): Uint8Array {
  const data = new Uint8Array(width * height * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = rgba[0]
    data[i + 1] = rgba[1]
    data[i + 2] = rgba[2]
    data[i + 3] = rgba[3]
  }
  const png = codec.encodePNG({ width, height, data })
  if (!png) throw new Error('Failed to encode flat test PNG')
  return png
}

function encodeAs(png: Uint8Array, format: 'PNG' | 'JPG' | 'WEBP'): Uint8Array {
  if (format === 'PNG') return png
  const bytes = reencodeImage(ck, png, format, 90)
  if (!bytes) throw new Error(`Failed to reencode test ${format}`)
  return bytes
}

test.each(['PNG', 'JPG', 'WEBP'] as const)(
  '%s: flat white is near 1, flat black is near 0, and a black/white split spans 0 to 1',
  async (format) => {
    const tolerance = format === 'PNG' ? 1e-6 : 0.02

    const white = await pictureLuminancePercentiles(encodeAs(flatPng(64, 36, [255, 255, 255, 255]), format), '#000000')
    expect(Math.abs(white.p5 - 1)).toBeLessThan(tolerance)
    expect(Math.abs(white.p95 - 1)).toBeLessThan(tolerance)

    const black = await pictureLuminancePercentiles(encodeAs(flatPng(64, 36, [0, 0, 0, 255]), format), '#ffffff')
    expect(black.p5).toBeLessThan(tolerance)
    expect(black.p95).toBeLessThan(tolerance)

    const splitPng = makePng(160, 90, (x) => (x < 80 ? [0, 0, 0, 255] : [255, 255, 255, 255]))
    const split = await pictureLuminancePercentiles(encodeAs(splitPng, format), '#808080')
    expect(split.p5).toBeLessThan(tolerance)
    expect(Math.abs(split.p95 - 1)).toBeLessThan(tolerance)
  },
)

test('transparent PNG composites over backgroundHex', async () => {
  const transparent = flatPng(48, 27, [0, 0, 0, 0])
  const overGrey = await pictureLuminancePercentiles(transparent, '#808080')
  expect(overGrey.p5).toBeCloseTo(0.216, 3)
  expect(overGrey.p95).toBeCloseTo(0.216, 3)

  // Verify RGB channel order in backgroundHex and WCAG luminance weights (0.2126 R + 0.7152 G + 0.0722 B).
  expect((await pictureLuminancePercentiles(transparent, '#ff0000')).p5).toBeCloseTo(0.2126, 4)
  expect((await pictureLuminancePercentiles(transparent, '#00ff00')).p5).toBeCloseTo(0.7152, 4)
  expect((await pictureLuminancePercentiles(transparent, '#0000ff')).p5).toBeCloseTo(0.0722, 4)

  const halfWhite = flatPng(48, 27, [255, 255, 255, 128])
  const overBlack = await pictureLuminancePercentiles(halfWhite, '#000000')
  const midGreyLuminance = ((128 / 255 + 0.055) / 1.055) ** 2.4
  expect(overBlack.p5).toBeCloseTo(midGreyLuminance, 4)
  expect(overBlack.p95).toBeCloseTo(midGreyLuminance, 4)

  // Downscaling transparent-black beside opaque-white over white must not leave a dark halo.
  const checker = makePng(960, 540, (x) => (x % 2 === 0 ? [0, 0, 0, 0] : [255, 255, 255, 255]))
  const overWhite = await pictureLuminancePercentiles(checker, '#ffffff')
  expect(overWhite.p5).toBeCloseTo(1, 6)
  expect(overWhite.p95).toBeCloseTo(1, 6)
})

test('cover scaling crops wider and taller pictures around their centre', async () => {
  // 100x200 covered into 480x270 keeps only the middle ~56.25 rows; white top/bottom bands are cropped out.
  const tall = makePng(100, 200, (_, y) => (y >= 50 && y < 150 ? [0, 0, 0, 255] : [255, 255, 255, 255]))
  const tallResult = await pictureLuminancePercentiles(tall, '#ffffff')
  expect(tallResult.p5).toBe(0)
  expect(tallResult.p95).toBe(0)

  // 200x50 covered into 480x270 keeps only the middle ~88.9 columns; white left/right bands are cropped out.
  const wide = makePng(200, 50, (x) => (x >= 45 && x < 155 ? [0, 0, 0, 255] : [255, 255, 255, 255]))
  const wideResult = await pictureLuminancePercentiles(wide, '#ffffff')
  expect(wideResult.p5).toBe(0)
  expect(wideResult.p95).toBe(0)
})

test('percentiles use nearest rank over the 480x270 pixels', async () => {
  // 24 of 480 columns = 5.0% (6,480 pixels): nearest rank puts p5 on the 6,480th pixel (black).
  const exactlyFivePercentBlack = makePng(480, 270, (x) => (x < 24 ? [0, 0, 0, 255] : [255, 255, 255, 255]))
  expect(await pictureLuminancePercentiles(exactlyFivePercentBlack, '#808080')).toEqual({ p5: 0, p95: 1 })

  const underFivePercentBlack = makePng(480, 270, (x) => (x < 23 ? [0, 0, 0, 255] : [255, 255, 255, 255]))
  expect(await pictureLuminancePercentiles(underFivePercentBlack, '#808080')).toEqual({ p5: 1, p95: 1 })

  // 456 of 480 columns = 95.0% (123,120 pixels): nearest rank puts p95 on the 123,120th pixel (black).
  const exactlyNinetyFivePercentBlack = makePng(480, 270, (x) => (x < 456 ? [0, 0, 0, 255] : [255, 255, 255, 255]))
  expect(await pictureLuminancePercentiles(exactlyNinetyFivePercentBlack, '#808080')).toEqual({ p5: 0, p95: 0 })

  const underNinetyFivePercentBlack = makePng(480, 270, (x) => (x < 455 ? [0, 0, 0, 255] : [255, 255, 255, 255]))
  expect(await pictureLuminancePercentiles(underNinetyFivePercentBlack, '#808080')).toEqual({ p5: 0, p95: 1 })
})

test('handles both a 4000x2000 picture (within 5 s CPU time) and a 100x100 picture', async () => {
  const smallPng = flatPng(100, 100, [64, 128, 192, 255])
  const small = await pictureLuminancePercentiles(smallPng, '#000000')
  expect(Number.isFinite(small.p5) && small.p5 >= 0 && small.p5 <= 1).toBe(true)
  expect(Number.isFinite(small.p95) && small.p95 >= 0 && small.p95 <= 1).toBe(true)

  // Vary brightness across rows so both downscaling and sorting process distinct values.
  const width = 4000
  const height = 2000
  const data = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    const shade = Math.floor((y * 255) / (height - 1))
    const rowStart = y * width * 4
    for (let x = 0; x < width; x++) {
      const i = rowStart + x * 4
      data[i] = shade
      data[i + 1] = shade
      data[i + 2] = shade
      data[i + 3] = 255
    }
  }
  const largePng = codec.encodePNG({ width, height, data })
  if (!largePng) throw new Error('Failed to encode 4000x2000 test PNG')

  const cpuStart = process.cpuUsage()
  const large = await pictureLuminancePercentiles(largePng, '#000000')
  const cpuUsed = process.cpuUsage(cpuStart)
  const cpuMs = (cpuUsed.user + cpuUsed.system) / 1000

  expect(Number.isFinite(large.p5) && large.p5 >= 0 && large.p5 < 0.05).toBe(true)
  expect(Number.isFinite(large.p95) && large.p95 > 0.85 && large.p95 <= 1).toBe(true)
  expect(cpuMs).toBeLessThan(5_000)
})

test('refuses garbage bytes and SVG bytes with plain messages', async () => {
  const garbage = new Uint8Array([0x00, 0x11, 0x22, 0x33, 0x44, 0x55])
  await expect(pictureLuminancePercentiles(garbage, '#ffffff')).rejects.toThrow(
    "Can't read this picture. Use a PNG, JPEG or WebP.",
  )
  await expect(pictureLuminancePercentiles(new Uint8Array(), '#ffffff')).rejects.toThrow(
    "Can't read this picture. Use a PNG, JPEG or WebP.",
  )

  const encoder = new TextEncoder()
  for (const svg of [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
    '\uFEFF  <?xml version="1.0" encoding="UTF-8"?>\n<!-- gradient -->\n<svg viewBox="0 0 10 10"/>',
  ]) {
    await expect(pictureLuminancePercentiles(encoder.encode(svg), '#ffffff')).rejects.toThrow(
      /SVG backgrounds are measured from their own colours/,
    )
  }
})
