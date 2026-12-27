import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { renderThumbnails } from './render-template-thumbnails.ts'

test('skip requires matching content, photos and output, removed sources lose their previews', async ({ onTestFinished }) => {
  const root = mkdtempSync(join(tmpdir(), 'design-thumbnails-'))
  onTestFinished(() => rmSync(root, { recursive: true }))
  mkdirSync(join(root, 'templates/flyer'), { recursive: true })
  mkdirSync(join(root, 'public/pictures'), { recursive: true })
  const input = join(root, 'templates/flyer/test.jsx')
  const output = join(root, 'public/thumbnails/flyer/test.webp')
  const draw = vi.fn(async (source: string) => Buffer.from(source))
  const run = () => renderThumbnails(root, draw)
  const photo = join(root, 'public/pictures/cat.jpg')
  writeFileSync(photo, 'one cat')
  writeFileSync(join(root, 'templates/pictures.json'), JSON.stringify({ 'flyer/test': { Photo: 'cat' } }))
  writeFileSync(input, 'first')
  expect(await run()).toEqual({ rendered: 1, skipped: 0 })
  expect(await run()).toEqual({ rendered: 0, skipped: 1 })
  expect(draw.mock.calls).toEqual([['first', { Photo: 'cat' }]])
  writeFileSync(photo, 'another cat')
  expect(await run()).toEqual({ rendered: 1, skipped: 0 })
  writeFileSync(input, 'next')
  await run()
  expect(readFileSync(output, 'utf8')).toBe('next')
  rmSync(output)
  await run()
  expect(existsSync(output)).toBe(true)
  rmSync(input)
  await run()
  expect(existsSync(output)).toBe(false)
})

test('CanvasKit renders a template with local fonts and icons without fetching', async ({ onTestFinished }) => {
  const fetch = vi.fn(() => { throw new Error('Unexpected network request') })
  vi.stubGlobal('fetch', fetch)
  onTestFinished(() => { vi.unstubAllGlobals() })
  const { renderTemplateThumbnail } = await import('../src/engine/node-thumbnails.ts')
  const source = readFileSync('templates/flyer-bake-sale.jsx', 'utf8')
  const bytes = Buffer.from(await renderTemplateThumbnail(source))
  expect(bytes.length).toBeGreaterThan(1000)
  expect(bytes.toString('ascii', 8, 12) === 'WEBP' || bytes.toString('ascii', 1, 4) === 'PNG').toBe(true)
  await renderTemplateThumbnail('<Frame name="Icon" w={80} h={80}><Icon name="lucide:star" size={48} /></Frame>')
  expect(fetch).not.toHaveBeenCalled()
}, 90_000) // CanvasKit loads and renders twice: 9 s alone, past 20 s beside the whole suite at background priority (12-20)
