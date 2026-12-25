import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createEditor } from '@open-pencil/core'
import { fontManager, FontManager, fontTableView, sfntFont } from '@open-pencil/core/text'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { fontFile } from '../../tests/helpers/font-file.ts'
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

async function reloadFonts() {
  // A different manager has no cached bytes, even though this family is also in our catalogue.
  vi.resetModules()
  const manager = new FontManager()
  vi.doMock('@open-pencil/core/text', async importOriginal => ({
    ...await importOriginal<typeof import('@open-pencil/core/text')>(), fontManager: manager,
  }))
  const reloaded = await import('./user-fonts.ts')
  await reloaded.restoreUserFonts()
  return { manager, reloaded }
}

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

  const { manager, reloaded } = await reloadFonts()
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
  expect(await missingFonts(editor.graph, page)).toMatchObject([{ family: 'Absent', name: 'Regular' }])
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

test('.fig export warns about an imported font used only on an unopened page', async () => {
  const { addUserFont } = await import('./user-fonts.ts')
  const { exportDesign } = await import('./export.ts')
  const editor = createEditor()
  const { graph } = editor
  graph.createNode('TEXT', editor.state.currentPageId, { text: 'Front' })
  graph.createNode('TEXT', graph.addPage('Back').id, { text: 'Back', fontFamily: await addUserFont(file) })
  await openFigBytes(editor, await serializeDocument(editor))
  const first = editor.state.currentPageId
  expect(editor.graph.getChildren(editor.graph.getPages()[1]!.id)).toHaveLength(0)
  const { warnings } = await exportDesign(editor, { format: 'fig', scope: 'document' })
  expect(warnings).toContainEqual(expect.stringMatching(/Bebas Neue.*stay on this device/))
  expect(editor.state.currentPageId).toBe(first)
  editor.dispose()
})

test('Variable includes imported fonts outside the catalogue, even after reload', async () => {
  const { addUserFont } = await import('./user-fonts.ts')
  await addUserFont(fontFile('public/fonts/spacegrotesk/SpaceGrotesk[wght].ttf', { 'Space Grotesk': 'Local Grotesk' }))
  await addUserFont(fontFile('public/fonts/bebasneue/BebasNeue-Regular.ttf', { 'Bebas Neue': 'Local Sans' }))
  await reloadFonts()
  const { listFontFamilies } = await import('./font-pairings.ts')
  const editor = createEditor()
  const found = listFontFamilies(editor.graph, { filter: 'variable', query: 'Local' })
  expect(found.map(font => font.family)).toEqual(['Local Grotesk'])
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

test.each([
  ['public/fonts/spacegrotesk/SpaceGrotesk[wght].ttf', 600, 'SemiBold'],
  ['node_modules/@open-pencil/core/assets/CaveatVariable.woff2', 500, 'Medium'],
  ['node_modules/@open-pencil/core/assets/CaveatVariable.woff2', 600, 'SemiBold'],
] as const)('the saved axis in %s draws weight %i offline on first use after reload', async (path, fontWeight, style) => {
  const { addUserFont } = await import('./user-fonts.ts')
  const font = new File([readFileSync(path)], path)
  const family = await addUserFont(font)
  const fetch = vi.fn(async () => new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', fetch)
  const { manager, reloaded } = await reloadFonts()
  const editor = createEditor()
  const page = editor.state.currentPageId
  editor.graph.createNode('TEXT', page, { text: 'Title', fontFamily: family, fontWeight })
  expect(await reloaded.missingFonts(editor.graph, page)).toEqual([])
  expect(manager.loadedData(family, style)).toEqual(await sfntFont(await font.arrayBuffer()))
  expect(reloaded.figFontNotice(editor.graph)).toContain(family)
  expect(fetch).not.toHaveBeenCalled()
  editor.dispose()
})

test('an italic instance named Bold leaves both slants in the catalogue and loads the right files', async () => {
  const { addUserFont } = await import('./user-fonts.ts')
  const upright = readFileSync('public/fonts/lora/Lora[wght].ttf')
  const italic = readFileSync('public/fonts/lora/Lora-Italic[wght].ttf')
  // Keep the italic bits but omit the slant in the instance name.
  const at = italic.lastIndexOf(Buffer.from('Bold Italic', 'utf16le').swap16())
  Buffer.from('Bold       ', 'utf16le').swap16().copy(italic, at)
  await addUserFont(new File([upright], 'upright.ttf'))
  await addUserFont(new File([italic], 'italic.ttf'))
  const { manager } = await reloadFonts()
  const faces = await manager.familyFaces('Lora')
  expect.soft(faces?.filter(face => face.style === 'Bold').map(face => face.italic).sort()).toEqual([false, true])
  expect(Buffer.from((await manager.loadFont('Lora', 'Bold'))!).equals(upright)).toBe(true)
  expect(Buffer.from((await manager.loadFont('Lora', 'Bold Italic'))!).equals(italic)).toBe(true)
})

test('the CanvasKit fallback imports WOFF 1 but never saves a blank family', async () => {
  const { addUserFont, userFontFamilies } = await import('./user-fonts.ts')
  // WOFF 1 compression of public/fonts/bebasneue/BebasNeue-Regular.ttf, licensed there under OFL.txt.
  const woff = readFileSync('src/engine/fixtures/BebasNeue-Regular.woff')
  expect(await addUserFont(new File([woff], 'renamed.woff'))).toBe('Bebas Neue')
  const nameless = await file.arrayBuffer()
  const name = fontTableView(nameless, 'name')!
  new Uint8Array(nameless, name.byteOffset, name.byteLength).fill(0)
  await expect(addUserFont(new File([nameless], 'empty.ttf'))).rejects.toThrow()
  expect(userFontFamilies.value).toEqual(['Bebas Neue'])
})

test('a computer family named constructor can be searched and left to the local font loader', async () => {
  const { computerFontFamilies } = await import('./user-fonts.ts')
  const { listFontFamilies } = await import('./font-pairings.ts')
  const { loadOurFont } = await import('./fonts.ts')
  const editor = createEditor()
  computerFontFamilies.value = ['constructor']
  expect(listFontFamilies(editor.graph, { filter: 'all', query: 'constructor' })).toMatchObject([{ family: 'constructor' }])
  expect(await loadOurFont('constructor', 'Regular')).toBeNull()
  editor.dispose()
})

test('granting computer fonts does not make bundled or catalogue families device-only in a .fig', async () => {
  const { computerFontFamilies, figFontNotice } = await import('./user-fonts.ts')
  const editor = createEditor()
  const available = ['Inter', 'Poppins', 'Noto Naskh Arabic']
  computerFontFamilies.value = [...available, 'My Local Font']
  for (const fontFamily of available) {
    editor.graph.createNode('TEXT', editor.state.currentPageId, { text: 'Title', fontFamily })
  }
  expect(figFontNotice(editor.graph)).toBeUndefined()
  editor.graph.createNode('TEXT', editor.state.currentPageId, { text: 'Title', fontFamily: 'My Local Font' })
  expect(figFontNotice(editor.graph)).toMatch(/^The \.fig names My Local Font\./)
  editor.dispose()
})

test('Save as file updates the undismissed notice as fonts are added and removed', async () => {
  const { addUserFont } = await import('./user-fonts.ts')
  const { createAutosaveController } = await import('../storage/autosave.ts')
  vi.stubGlobal('window', { showSaveFilePicker: async () => ({ createWritable: async () => ({ write: vi.fn(), close: vi.fn() }) }) })
  const editor = createEditor()
  const controller = createAutosaveController(editor)
  const text = async (font: File) => editor.graph.createNode('TEXT', editor.state.currentPageId, {
    text: 'Title', fontFamily: await addUserFont(font),
  })
  const first = await text(file)
  expect(await controller.saveAsFile()).toBe(true)
  expect(controller.state.notice).toContain('Bebas Neue')
  const second = await text(new File([readFileSync('public/fonts/poppins/Poppins-Regular.ttf')], 'second.ttf'))
  expect(await controller.saveAsFile()).toBe(true)
  expect(controller.state.notice).toContain('Poppins')
  editor.graph.deleteNode(first.id)
  editor.graph.deleteNode(second.id)
  expect(await controller.saveAsFile()).toBe(true)
  expect(controller.state.notice).toBeNull()
  controller.dispose()
  editor.dispose()
})
