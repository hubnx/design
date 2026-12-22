// Rule: a picture counts as hiding the fills under it only where its file has no transparency and it reaches every
// corner of its layer.
import type { Fill, SceneNode } from '@open-pencil/scene-graph'
import { stillFramePaint } from '@open-pencil/scene-graph/paints'
import { expect, test } from 'vitest'
import { pictureCovers } from './picture-cover.ts'

const u16 = (value: number) => [value >> 8, value & 255]
const u32 = (value: number) => [...u16(value >>> 16), ...u16(value & 0xffff)]
const ascii = (text: string) => [...text].map(letter => letter.charCodeAt(0))
const chunk = (name: string, data: number[]) => [...u32(data.length), ...ascii(name), ...data, 0, 0, 0, 0]

const RGB = 2, PALETTE = 3, RGBA = 6
const png = (width: number, height: number, colour: number, ...more: number[][]) => new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, ...chunk('IHDR', [...u32(width), ...u32(height), 8, colour, 0, 0, 0]), ...more.flat(), ...chunk('IDAT', [0]),
])
const orientation = (value: number) => [0xff, 0xe1, ...u16(34), ...ascii('Exif'), 0, 0,
  ...ascii('MM'), 0, 42, ...u32(8), ...u16(1), ...u16(0x0112), ...u16(3), ...u32(1), ...u16(value), 0, 0, ...u32(0)]
const tables = [0xff, 0xdb, ...u16(4), 0, 0]
const jpeg = (width: number, height: number, before = tables) => new Uint8Array([
  0xff, 0xd8, ...before, 0xff, 0xc0, ...u16(17), 8, ...u16(height), ...u16(width), 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0, 0xff, 0xd9,
])
const webp = (flags: number) => new Uint8Array([
  ...ascii('RIFF'), 22, 0, 0, 0, ...ascii('WEBPVP8X'), 10, 0, 0, 0, flags, 0, 0, 0, 99, 0, 0, 49, 0, 0,
])

const layer = { width: 200, height: 100 } as SceneNode
const fill = (changes: Partial<Fill> = {}) => ({ ...stillFramePaint('picture'), ...changes })

test('a photo filling its layer covers it, in every format', () => {
  expect(pictureCovers(fill(), layer, jpeg(400, 300))).toBe(true)
  expect(pictureCovers(fill(), layer, png(400, 300, RGB))).toBe(true)
  expect(pictureCovers(fill(), layer, webp(0))).toBe(true)
})

test('a file with room for transparency, or that can’t be read, doesn’t', () => {
  expect(pictureCovers(fill(), layer, png(400, 300, RGBA))).toBe(false)
  expect(pictureCovers(fill(), layer, png(400, 300, PALETTE))).toBe(true)
  expect(pictureCovers(fill(), layer, png(400, 300, PALETTE, chunk('tRNS', [0])))).toBe(false)
  expect(pictureCovers(fill(), layer, webp(0x10))).toBe(false)
  expect(pictureCovers(fill(), layer, new Uint8Array([1, 2, 3]))).toBe(false)
  expect(pictureCovers(fill(), layer, undefined)).toBe(false)
})

test('a picture fitted inside its layer covers it only when it has the same shape, tiles always', () => {
  const fit = fill({ imageScaleMode: 'FIT' })
  expect(pictureCovers(fit, layer, jpeg(400, 300))).toBe(false)
  expect(pictureCovers(fit, layer, jpeg(400, 200))).toBe(true)
  expect(pictureCovers(fill({ imageScaleMode: 'TILE' }), layer, jpeg(20, 20))).toBe(true)
})

test('a photo that the camera marks as turned is measured the way it is shown', () => {
  const fit = fill({ imageScaleMode: 'FIT' })
  expect(pictureCovers(fit, layer, jpeg(100, 200, orientation(6)))).toBe(true)
  expect(pictureCovers(fit, layer, jpeg(200, 100, orientation(6)))).toBe(false)
})
