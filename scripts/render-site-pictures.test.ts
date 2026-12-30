import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { expect, test } from 'vitest'
import { renderIcon, SHARE_SIZE } from '../src/engine/node-pictures.ts'
import { JOBS } from '../src/jobs.ts'
import { sharePictureUrl } from '../src/templates/paths.ts'
import { ICONS } from './render-site-pictures.ts'

/** A JPEG's size, from its frame header. */
function jpegSize(bytes: Buffer) {
  let at = 2
  while (![0xc0, 0xc1, 0xc2].includes(bytes[at + 1]!)) at += 2 + bytes.readUInt16BE(at + 2)
  return { width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) }
}

test('the icon files are what the script draws from favicon.svg, full squares with no see-through corner', async () => {
  const svg = readFileSync('public/favicon.svg', 'utf8')
  for (const [file, size] of Object.entries(ICONS)) {
    const png = PNG.sync.read(readFileSync(`public/${file}`))
    expect([png.width, png.height], file).toEqual([size, size])
    expect([...png.data.subarray(0, 4)], file).toEqual([0xb4, 0x47, 0x0a, 0xff])
    expect(png.data.equals(PNG.sync.read(Buffer.from(await renderIcon(svg, size))).data), file).toBe(true)
  }
})

test('the start page, the app’s page and every job have a picture to share, small enough for WhatsApp to show', () => {
  for (const path of ['/', '/app/', ...JOBS.map((job) => job.path)]) {
    const bytes = readFileSync('public' + sharePictureUrl(path))
    expect(jpegSize(bytes), path).toEqual(SHARE_SIZE)
    expect(bytes.length, path).toBeLessThan(300_000)
  }
})
