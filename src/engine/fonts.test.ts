// Rule: a Figma style name picks the face that draws it (docs/gate0.md › Check 7, our own fonts).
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

test('a variable face offers every weight, a static face its own', () => {
  expect(familyFaces(fontCatalogue.Montserrat!)).toHaveLength(18)
  expect(familyFaces(fontCatalogue['Bebas Neue']!)).toEqual([{ weight: 400, italic: false, style: '400' }])
})

test('a font download cut off by the network is fetched again on the next try', async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue(new Response(new Uint8Array([1])))
  vi.stubGlobal('fetch', fetch)
  onTestFinished(() => { vi.unstubAllGlobals() })
  await expect(loadOurFont('Poppins', 'Regular')).rejects.toThrow('offline')
  expect((await loadOurFont('Poppins', 'Regular'))?.byteLength).toBe(1)
  expect(fetch).toHaveBeenCalledTimes(2)
})
