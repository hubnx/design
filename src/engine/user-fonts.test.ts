import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createEditor } from '@open-pencil/core'
import { fontManager, FontManager } from '@open-pencil/core/text'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { createStubIndexedDB } from '../storage/stub-idb.ts'
import { openFigBytes, serializeDocument } from './document-io.ts'

const bytes = readFileSync('public/fonts/bebasneue/BebasNeue-Regular.ttf')
const file = new File([bytes], 'renamed.ttf')

beforeEach(() => {
  vi.resetModules()
  vi.stubGlobal('indexedDB', createStubIndexedDB().idb)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.doUnmock('@open-pencil/core/text')
})

test('the file names its own family, draws in CanvasKit and reloads from storage with no network', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const { addUserFont, userFontFamilies } = await import('./user-fonts.ts')
  expect(await addUserFont(file)).toBe('Bebas Neue')
  expect(userFontFamilies.value).toEqual(['Bebas Neue'])
  const data = fontManager.loadedData('Bebas Neue', 'Regular')!
  const typeface = (await getCanvasKit()).Typeface.MakeFreeTypeFaceFromData(data)!
  expect(typeface.getFamilyName()).toBe('Bebas Neue')
  expect(typeface.getGlyphIDs('Design').every(id => id > 0)).toBe(true)
  typeface.delete()

  // A different manager has no cached bytes, even though this family is also in our catalogue.
  vi.resetModules()
  const manager = new FontManager()
  vi.doMock('@open-pencil/core/text', async importOriginal => ({
    ...await importOriginal<typeof import('@open-pencil/core/text')>(), fontManager: manager,
  }))
  const reloaded = await import('./user-fonts.ts')
  await reloaded.restoreUserFonts()
  expect(reloaded.userFontFamilies.value).toEqual(['Bebas Neue'])
  expect(await manager.listFamilies()).toContain('Bebas Neue')
  expect(await manager.listFamilies()).toContain('Poppins')
  expect(manager.enabledOnlineFontProviders()).toEqual([])
  expect(Buffer.from((await manager.loadFont('Bebas Neue'))!)).toEqual(bytes)
  expect(fetch).not.toHaveBeenCalled()
})

test('a non-font is rejected before writing anything, even with a font extension', async () => {
  const { addUserFont, userFontFamilies } = await import('./user-fonts.ts')
  await expect(addUserFont(new File(['plain text'], 'bad.ttf'))).rejects.toThrow()
  expect(userFontFamilies.value).toEqual([])
})

test('storage failure rejects the import without listing an unsaved font', async () => {
  const store = createStubIndexedDB()
  vi.stubGlobal('indexedDB', store.idb)
  store.failNextWrite = new Error('Quota exceeded')
  const { addUserFont, userFontFamilies } = await import('./user-fonts.ts')
  await expect(addUserFont(file)).rejects.toThrow(/storage/)
  expect(userFontFamilies.value).toEqual([])
})

test('WOFF2 is decoded and listed under its internal name', async () => {
  const { addUserFont } = await import('./user-fonts.ts')
  const caveat = readFileSync('node_modules/@open-pencil/core/assets/CaveatVariable.woff2')
  expect(await addUserFont(new File([caveat], 'type.woff2'))).toBe('Caveat')
  expect(fontManager.isLoaded('Caveat')).toBe(true)
})

test('missing fonts include styled ranges and clear when the font is available', async () => {
  const { missingFonts, addUserFont } = await import('./user-fonts.ts')
  await addUserFont(file)
  const editor = createEditor()
  const page = editor.state.currentPageId
  editor.graph.createNode('TEXT', page, {
    text: 'AB', fontFamily: 'Bebas Neue', styleRuns: [{ start: 1, length: 1, style: { fontFamily: 'Absent' } }],
  })
  expect(await missingFonts(editor.graph, page)).toEqual(['Absent Regular'])
  await fontManager.markLoaded('Absent', 'Regular', await file.arrayBuffer())
  expect(await missingFonts(editor.graph, page)).toEqual([])
  editor.dispose()
})

test('.fig keeps the family name without carrying the file and reports it on download', async () => {
  const { addUserFont } = await import('./user-fonts.ts')
  const { exportDesign } = await import('./export.ts')
  const editor = createEditor()
  const family = await addUserFont(file)
  editor.graph.createNode('TEXT', editor.state.currentPageId, { text: 'Title', fontFamily: family })
  const saved = await serializeDocument(editor)
  expect(saved.byteLength).toBeLessThan(file.size)
  await openFigBytes(editor, saved)
  expect([...editor.graph.nodes.values()].find(node => node.text === 'Title')?.fontFamily).toBe(family)
  const { warnings } = await exportDesign(editor, { format: 'fig', scope: 'document' })
  expect(warnings).toContainEqual(expect.stringMatching(/Bebas Neue.*stay on this device/))
  editor.dispose()
})

test('restoring files never asks for computer fonts, and only granted families are listed once', async () => {
  const request = vi.spyOn(fontManager, 'requestLocalFontAccess').mockResolvedValueOnce([])
  const { restoreUserFonts, useComputerFonts, computerFontFamilies } = await import('./user-fonts.ts')
  await restoreUserFonts()
  expect(request).not.toHaveBeenCalled()
  await expect(useComputerFonts()).rejects.toThrow()
  expect(computerFontFamilies.value).toEqual([])
  request.mockResolvedValue(['Regular', 'Bold'].map(style => ({
    family: 'Example', style, fullName: 'Example ' + style, postscriptName: 'Example-' + style,
  })))
  await useComputerFonts()
  expect(computerFontFamilies.value).toEqual(['Example'])
})
