// Rule: a Figma style name picks the face that draws it (docs/gate0.md › Check 7, our own fonts).
import { readFileSync } from 'node:fs'
import { describe, expect, onTestFinished, test, vi } from 'vitest'
vi.mock('@open-pencil/core/text', () => ({ DEFAULT_WEB_FONT_PROVIDER_SETTINGS: {}, fontManager: {}, standardFace: (weight: number, italic: boolean) => ({ weight, italic, style: `${weight}${italic ? 'i' : ''}` }) }))
const { familyFaces, loadOurFont, pickFace, readStyle } = await import('./fonts.ts')
const { fontCatalogue } = await import('./font-catalogue.ts')

describe('readStyle', () => {
  test.each([
    ['Regular', 400, false], ['SemiBold Italic', 600, true], ['ExtraBold', 800, false], ['Bold', 700, false], ['Black Italic', 900, true], ['Light', 300, false],
  ])('%s', (style, weight, italic) => expect(readStyle(style)).toEqual({ weight, italic }))
})

describe('pickFace', () => {
  test('a static family gives the nearest weight in the same slant', () => {
    expect(pickFace(fontCatalogue.Poppins!, 'SemiBold Italic')?.file).toBe('poppins/Poppins-SemiBoldItalic.ttf')
    expect(pickFace(fontCatalogue['Bebas Neue']!, 'Bold')?.file).toBe('bebasneue/BebasNeue-Regular.ttf')
  })
  test('a variable family gives its variable file in the same slant', () => {
    expect(pickFace(fontCatalogue.Montserrat!, 'ExtraBold')?.file).toBe('montserrat/Montserrat[wght].ttf')
    expect(pickFace(fontCatalogue.Montserrat!, 'Bold Italic')?.file).toBe('montserrat/Montserrat-Italic[wght].ttf')
  })
})

test('a variable face offers the weights its file draws, a static face its own', () => {
  expect(familyFaces(fontCatalogue.Montserrat!)).toHaveLength(18)
  expect(familyFaces(fontCatalogue.Caveat!).map(({ weight }) => weight)).toEqual([400, 500, 600, 700])
  expect(familyFaces(fontCatalogue['Bebas Neue']!)).toEqual([{ weight: 400, italic: false, style: '400' }])
})

test.each(Object.values(fontCatalogue).flat())('$file draws the weights the catalogue gives it', ({ file, weight }) => {
  const bytes = readFileSync(new URL(`../../public/fonts/${file}`, import.meta.url))
  const table = (tag: string) => {
    for (let at = 12; at < 12 + 16 * bytes.readUInt16BE(4); at += 16) if (bytes.toString('latin1', at, at + 4) === tag) return bytes.readUInt32BE(at + 8)
    return null
  }
  const variations = table('fvar')
  if (typeof weight === 'number') {
    expect(variations).toBeNull()
    // Some files say 250 and 275 for Thin and ExtraLight, the old way round a Windows fault.
    expect(bytes.readUInt16BE(table('OS/2')! + 4)).toBeOneOf([weight, { 100: 250, 200: 275 }[weight]])
    return
  }
  const [first, count, size] = [4, 8, 10].map(at => bytes.readUInt16BE(variations! + at)) as [number, number, number]
  const axes = Array.from({ length: count }, (_, index) => variations! + first + index * size)
  const axis = axes.find(at => bytes.toString('latin1', at, at + 4) === 'wght')!
  expect([bytes.readInt32BE(axis + 4) / 65536, bytes.readInt32BE(axis + 12) / 65536]).toEqual(weight)
})

test('a font download cut off by the network is fetched again on the next try', async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue(new Response(new Uint8Array([1])))
  vi.stubGlobal('fetch', fetch)
  onTestFinished(() => { vi.unstubAllGlobals() })
  await expect(loadOurFont('Poppins', 'Regular')).rejects.toThrow('offline')
  expect((await loadOurFont('Poppins', 'Regular'))?.byteLength).toBe(1)
  expect(fetch).toHaveBeenCalledTimes(2)
})

test('DM Sans, whose file has a comma in its name, is asked for by an address Vite’s own server finds', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(new Uint8Array([1])))
  vi.stubGlobal('fetch', fetch)
  onTestFinished(() => { vi.unstubAllGlobals() })
  await loadOurFont('DM Sans', 'Regular')
  // That server reads an address with decodeURI, which leaves %2C as it is.
  const address = decodeURI(fetch.mock.calls[0]![0])
  expect(address).toBe('/fonts/dmsans/DMSans[opsz,wght].ttf')
  expect(readFileSync(`public${address}`).byteLength).toBeGreaterThan(100_000)
})
