import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'
import { expect, test } from 'vitest'
import { createDesignEditor, exportDesign, pictureLuminancePercentiles } from './index.ts'

function encodePng(width: number, height: number, data: Uint8Array): Uint8Array {
  const png = new PNG({ width, height })
  png.data.set(data)
  return new Uint8Array(PNG.sync.write(png, { deflateLevel: 1 }))
}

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
  return encodePng(width, height, data)
}

function flatPng(width: number, height: number, rgba: [number, number, number, number]): Uint8Array {
  const data = new Uint8Array(width * height * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = rgba[0]
    data[i + 1] = rgba[1]
    data[i + 2] = rgba[2]
    data[i + 3] = rgba[3]
  }
  return encodePng(width, height, data)
}

interface TestRect {
  x: number
  y: number
  width: number
  height: number
  color: { r: number; g: number; b: number; a: number }
}

async function renderRaster(
  format: 'png' | 'jpg' | 'webp',
  width: number,
  height: number,
  rects: TestRect[],
): Promise<Uint8Array> {
  const { editor, graph, page } = createDesignEditor()
  try {
    const frame = graph.createNode('FRAME', page.id, { x: 0, y: 0, width, height, fills: [] })
    for (const rect of rects) {
      graph.createNode('RECTANGLE', frame.id, {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        fills: [{ type: 'SOLID', color: rect.color, opacity: 1, visible: true }],
      })
    }
    const { data } = await exportDesign(editor, { format, scope: 'page', quality: 90 })
    if (!(data instanceof Uint8Array)) throw new Error(`Expected binary ${format} output`)
    if (format === 'png') expect([...data.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47])
    if (format === 'jpg') expect([...data.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff])
    if (format === 'webp') expect([...data.subarray(0, 4), ...data.subarray(8, 12)]).toEqual([0x52, 0x49, 0x46, 0x46, 0x57, 0x45, 0x42, 0x50])
    return data
  } finally {
    editor.dispose()
  }
}

const WHITE = { r: 1, g: 1, b: 1, a: 1 }
const BLACK = { r: 0, g: 0, b: 0, a: 1 }

test.each(['png', 'jpg', 'webp'] as const)(
  '%s: flat white is near 1, flat black is near 0, and a black/white split spans 0 to 1',
  async (format) => {
    const tolerance = format === 'png' ? 1e-6 : 0.02

    const whiteBytes = await renderRaster(format, 64, 36, [{ x: 0, y: 0, width: 64, height: 36, color: WHITE }])
    const white = await pictureLuminancePercentiles(whiteBytes, '#000000')
    expect(Math.abs(white.p5 - 1)).toBeLessThan(tolerance)
    expect(Math.abs(white.p95 - 1)).toBeLessThan(tolerance)

    const blackBytes = await renderRaster(format, 64, 36, [{ x: 0, y: 0, width: 64, height: 36, color: BLACK }])
    const black = await pictureLuminancePercentiles(blackBytes, '#ffffff')
    expect(black.p5).toBeLessThan(tolerance)
    expect(black.p95).toBeLessThan(tolerance)

    const splitBytes = await renderRaster(format, 160, 90, [
      { x: 0, y: 0, width: 80, height: 90, color: BLACK },
      { x: 80, y: 0, width: 80, height: 90, color: WHITE },
    ])
    const split = await pictureLuminancePercentiles(splitBytes, '#808080')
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

  // Over black, alternating pixels composite to black and white; box averaging yields mid-grey rather than 0 or 1.
  const checkerOverBlack = await pictureLuminancePercentiles(checker, '#000000')
  expect(checkerOverBlack.p5).toBeCloseTo(midGreyLuminance, 4)
  expect(checkerOverBlack.p95).toBeCloseTo(midGreyLuminance, 4)
})

test('downscaling uses box averaging rather than nearest-neighbour sampling', async () => {
  const stripes = makePng(960, 540, (x) => (x % 2 === 0 ? [0, 0, 0, 255] : [255, 255, 255, 255]))
  const result = await pictureLuminancePercentiles(stripes, '#808080')
  const midGreyLuminance = ((128 / 255 + 0.055) / 1.055) ** 2.4
  expect(result.p5).toBeCloseTo(midGreyLuminance, 4)
  expect(result.p95).toBeCloseTo(midGreyLuminance, 4)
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

test('handles both a 4000x2000 picture (within 5 s elapsed time) and a 100x100 picture', async () => {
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
  const largePng = encodePng(width, height, data)

  const start = performance.now()
  const large = await pictureLuminancePercentiles(largePng, '#000000')
  const elapsedMs = performance.now() - start

  expect(Number.isFinite(large.p5) && large.p5 >= 0 && large.p5 < 0.05).toBe(true)
  expect(Number.isFinite(large.p95) && large.p95 > 0.85 && large.p95 <= 1).toBe(true)
  expect(elapsedMs).toBeLessThan(5_000)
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
    `<?xml version="1.0" encoding="UTF-8"?>\n<!-- ${'a'.repeat(4096)} -->\n<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>`,
    `<!DOCTYPE svg [<!ENTITY x "${'b'.repeat(4096)}">]>\n<svg viewBox="0 0 10 10"/>`,
  ]) {
    await expect(pictureLuminancePercentiles(encoder.encode(svg), '#ffffff')).rejects.toThrow(
      /SVG backgrounds are measured from their own colours/,
    )
  }

  const nonSvgWithLongComment = `<!-- ${'a'.repeat(4096)} -->\n<html><svg/></html>`
  await expect(pictureLuminancePercentiles(encoder.encode(nonSvgWithLongComment), '#ffffff')).rejects.toThrow(
    "Can't read this picture. Use a PNG, JPEG or WebP.",
  )
})

test('luminance tests do not import @open-pencil packages directly', () => {
  const source = readFileSync(fileURLToPath(import.meta.url), 'utf8')
  const engineImport = /\b(?:from|import|require)\s*\(?\s*['"]@open-pencil\//
  expect(engineImport.test(source)).toBe(false)
})
