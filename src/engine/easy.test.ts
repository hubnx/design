import { withHeadlessExport } from '@open-pencil/core/io/formats/raster'
import { computeAllLayouts } from '@open-pencil/core/layout'
import { fontManager } from '@open-pencil/core/text'
import { SceneGraph } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { stillFramePaint } from '@open-pencil/scene-graph/paints'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import { enableTyping } from '../../tests/helpers/enable-typing.ts'
import { auditDesign, createDesignEditor, DESIGN_PLUGIN_ID, getAltText, openFigBytes, serializeDocument, setAltText, type SceneNode } from './index.ts'
import { addOnTop, addPicture, easySelection, hiddenToolKeys, layerKeys, layersOf, localFonts, placeAt, skipLocked, startingStyle, startText, viewportCentre } from './easy.ts'
import { createLayerClipboard, readyToCopy } from './clipboard.ts'
import { fontCatalogue } from './font-catalogue.ts'

const ink = { ...colorToFill('#11223380'), opacity: 0.75 }
const gradient = { ...ink, type: 'GRADIENT_LINEAR' as const, gradientStops: [
  { position: 0, color: ink.color }, { position: 1, color: colorToFill('#abcdef').color },
] }
const photo = { ...stillFramePaint('old'), imageScaleMode: 'FIT' as const, opacity: 0.5 }
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
const file = new File([png], 'Cover.png', { type: 'image/png' })
const pictureSized = (width: number, height: number) =>
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width, height, close() {} })))

function fixture() {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const outer = graph.createNode('FRAME', page.id)
  const group = graph.createNode('FRAME', outer.id, { width: 600, height: 300 })
  const text = graph.createNode('TEXT', group.id, {
    text: 'Bake sale', fontFamily: 'Inter', fontWeight: 700, italic: true, fontSize: 18,
    styleRuns: [{ start: 5, length: 4, style: { fontFamily: 'Lora', fontWeight: 400, fontSize: 12, fills: [colorToFill('#123456')] } }],
    fills: [photo, colorToFill('#abcabc'), ink],
  })
  const slot = graph.createNode('ELLIPSE', group.id, { x: 100, y: 45, width: 160, height: 160, fills: [ink, gradient] })
  function select(id: string) {
    editor.select([id])
    return easySelection(editor, id)!
  }
  return { editor, graph, group, text, slot, select }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('family, size and colour are separate named steps that reach every character and keep alpha and other paints', async () => {
  const { editor, text, select } = fixture()
  const before = structuredClone(text)
  const load = vi.spyOn(fontManager, 'loadFont').mockResolvedValue(new ArrayBuffer(1))
  expect(localFonts.value).toEqual(expect.arrayContaining(['Inter', 'Noto Naskh Arabic', ...Object.keys(fontCatalogue)]))
  const controls = select(text.id)
  expect(controls.colour).toBe('#112233')
  const pending = controls.setFont('Poppins')
  expect(text.fontFamily).toBe('Inter')
  await pending
  expect(load.mock.calls.sort()).toEqual([['Poppins', 'Bold Italic'], ['Poppins', 'Regular Italic']])
  expect(text.styleRuns).toEqual([{ ...before.styleRuns[0], style: { fontWeight: 400, italic: true, fontSize: 12, fills: before.styleRuns[0]!.style.fills } }])
  select(text.id).setSize(32)
  select(text.id).setColour('#FE8062')
  const labels = ['Font Poppins', 'Font size 32 px', 'Colour #FE8062']
  expect(editor.undo.stacks.undo.map(step => step.label)).toEqual(labels)
  const after = structuredClone(text)
  expect(after).toMatchObject({ fontFamily: 'Poppins', fontWeight: 700, italic: true, fontSize: 32 })
  expect(after.styleRuns).toEqual([{ ...before.styleRuns[0], style: { fontWeight: 400 } }])
  expect(text.fills).toEqual([photo, before.fills[1], { ...ink, color: { ...colorToFill('#FE8062').color, a: ink.color.a } }])
  editor.undoAction()
  expect(text.fills).toEqual(before.fills)
  editor.undoAction()
  expect(text.fontSize).toBe(18)
  editor.undoAction()
  expect(text).toMatchObject({ fontFamily: 'Inter', styleRuns: before.styleRuns })
  for (const label of labels) {
    expect(editor.undo.peekRedo()?.label).toBe(label)
    editor.redoAction()
  }
  expect(text).toEqual(after)
})

test('a text styled in parts shows its first character, whose size and colour then go to all of it', () => {
  const { graph, group, select } = fixture()
  const text = graph.createNode('TEXT', group.id, { text: 'Bake sale', fontSize: 18, fills: [colorToFill('#111111')],
    styleRuns: [{ start: 0, length: 4, style: { fontSize: 12, fills: [colorToFill('#123456')] } }] })
  expect(select(text.id)).toMatchObject({ fontSize: 12, colour: '#123456' })
  select(text.id).setSize(24)
  select(text.id).setColour('#abcdef')
  expect(text).toMatchObject({ fontSize: 24, styleRuns: [] })
  expect(select(text.id)).toMatchObject({ fontSize: 24, colour: '#ABCDEF' })
})

test('a font chosen while typing loads the faces of every character, as it goes to them all', async () => {
  const { editor, text, select } = fixture()
  enableTyping(editor)
  const load = vi.spyOn(fontManager, 'loadFont').mockResolvedValue(new ArrayBuffer(1))
  const controls = select(text.id)
  editor.startTextEditing(text.id)
  expect(editor.state.editingTextId).toBe(text.id)
  await controls.setFont('Poppins')
  expect(load.mock.calls.sort()).toEqual([['Poppins', 'Bold Italic'], ['Poppins', 'Regular Italic']])
  expect(text.fontFamily).toBe('Poppins')
  expect(text.styleRuns.some(run => run.style.fontFamily)).toBe(false)
})

test('a family without the weight or slant takes the nearest it has', async () => {
  const { text, select } = fixture()
  const load = vi.spyOn(fontManager, 'loadFont').mockResolvedValue(new ArrayBuffer(1))
  await select(text.id).setFont('Bebas Neue')
  expect(text).toMatchObject({ fontFamily: 'Bebas Neue', fontWeight: 400, italic: false })
  expect(new Set(load.mock.calls.map(([, style]) => style))).toEqual(new Set(['Regular']))
})

test('a size, colour or font set by hand leaves the variable it followed, and stays when the file is opened again', async () => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  vi.spyOn(fontManager, 'loadFont').mockResolvedValue(new ArrayBuffer(1))
  const brand = graph.createCollection('Brand')
  const text = graph.createNode('TEXT', page.id, { text: 'Open late', fontFamily: 'Inter', fontSize: 40, fills: [colorToFill('#ff0000')] })
  editor.bindVariable(text.id, 'fontSize', graph.createVariable('Size', 'FLOAT', brand.id, 40).id)
  editor.bindVariable(text.id, 'fontFamily', graph.createVariable('Family', 'STRING', brand.id, 'Inter').id)
  editor.bindVariable(text.id, 'fills/0/color', graph.createVariable('Tint', 'COLOR', brand.id, colorToFill('#ff0000').color).id)
  const bound = structuredClone(text.boundVariables)
  expect(Object.keys(bound)).toHaveLength(3)
  const steps = editor.undo.stacks.undo.length
  editor.select([text.id])
  easySelection(editor, text.id)!.setSize(64)
  easySelection(editor, text.id)!.setColour('#00ff00')
  await easySelection(editor, text.id)!.setFont('Lora')
  expect(text.boundVariables).toEqual({})
  const reopened = createDesignEditor()
  onTestFinished(() => reopened.editor.dispose())
  await openFigBytes(reopened.editor, await serializeDocument(editor))
  const copy = [...reopened.editor.graph.nodes.values()].find(node => node.text === 'Open late')!
  expect(copy).toMatchObject({ fontSize: 64, fontFamily: 'Lora', boundVariables: {} })
  expect(copy.fills[0]?.color).toMatchObject({ r: 0, g: 1, b: 0 })
  while (editor.undo.stacks.undo.length > steps) editor.undoAction()
  expect(text).toMatchObject({ fontSize: 40, fontFamily: 'Inter', boundVariables: bound })
})

test('a missing or rejected font and a changed selection leave the layer and history untouched', async () => {
  const { editor, text, slot, select } = fixture()
  const before = structuredClone(text)
  const load = vi.spyOn(fontManager, 'loadFont').mockResolvedValue(null)
  const controls = select(text.id)
  await expect(controls.setFont('Poppins')).rejects.toThrow('Poppins')
  load.mockRejectedValue(new Error('offline'))
  await expect(controls.setFont('Poppins')).rejects.toThrow('offline')
  load.mockResolvedValue(new ArrayBuffer(1))
  const pending = controls.setFont('Poppins')
  select(slot.id)
  await pending
  expect(text).toEqual(before)
  expect(editor.undo.canUndo).toBe(false)
})

test.each([
  ['ELLIPSE', gradient], ['RECTANGLE', gradient], ['RECTANGLE', photo], ['FRAME', photo],
] as const)('replacement on %s keeps the same paint index, bounds, layout and siblings', async (type, paint) => {
  const { editor, graph, group, text, select } = fixture()
  const close = vi.fn()
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ close })))
  const slot = graph.createNode(type, group.id, { name: 'Any name', width: 85, height: 62, x: 75, y: 83,
    fills: [ink, paint, { ...colorToFill('#fefefe'), opacity: 0.2 }] })
  const { source, ...before } = structuredClone(slot)
  const sibling = structuredClone(text)
  const parent = structuredClone(group)
  await select(slot.id).replacePicture(file)
  const replacement = slot.fills[1]!
  expect(close).toHaveBeenCalledTimes(1)
  expect(graph.images.get(replacement.imageHash!)).toEqual(new Uint8Array(png))
  expect(replacement).toMatchObject({ type: 'IMAGE', opacity: paint.opacity, imageScaleMode: paint.type === 'IMAGE' ? 'FIT' : 'FILL' })
  expect(replacement.gradientStops).toBeUndefined()
  const after = { ...before, fills: before.fills.with(1, replacement) }
  expect(slot).toMatchObject(after)
  expect(editor.undo.peekUndo()?.label).toBe('Replace picture Cover.png')
  editor.undoAction()
  expect(slot).toMatchObject(before)
  expect(editor.undo.canUndo).toBe(false)
  editor.redoAction()
  expect(slot).toMatchObject(after)
  expect(text).toEqual(sibling)
  expect(group).toEqual(parent)
})

test.each([{ text: 'The old cover' }, { decorative: true }])('replacing a picture clears %j in the same undo step', async description => {
  const { editor, graph, group, select } = fixture()
  pictureSized(1, 1)
  const other = [{ pluginId: 'another', key: 'alt-text', value: 'Keep' }]
  const picture = graph.createNode('RECTANGLE', group.id, { fills: [photo], pluginData: other })
  setAltText(editor, picture.id, description)
  const before = getAltText(picture)
  const missing = () => auditDesign(graph, editor.state.currentPageId).pictures.map(row => row.nodeId)
  expect(missing()).not.toContain(picture.id)
  await select(picture.id).replacePicture(file)
  expect(missing()).toContain(picture.id)
  expect(picture.pluginData).toEqual(other)
  editor.undoAction()
  expect(picture.fills).toEqual([photo])
  expect(getAltText(picture)).toEqual(before)
  editor.redoAction()
  expect(missing()).toContain(picture.id)
})

test.each(['first', 'second'])('replacing a component picture clears descriptions only on copies following its fill on the %s page', async which => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  pictureSized(1, 1)
  const component = graph.createNode('COMPONENT', page.id)
  const original = graph.createNode('RECTANGLE', component.id, { fills: [stillFramePaint(editor.storeImage(png.subarray(0, 20)))] })
  const copies = which === 'first' ? page : graph.addPage('Second')
  const follows = graph.createInstance(component.id, copies.id)!
  const own = graph.createInstance(component.id, page.id)!
  editor.updateNodeWithUndo(own.childIds[0]!, { fills: [stillFramePaint(editor.storeImage(png.subarray(0, 30)))] }, 'Replace picture')
  setAltText(editor, original.id, { text: 'Lake' })
  setAltText(editor, follows.childIds[0]!, { text: 'Lake in winter' })
  setAltText(editor, own.childIds[0]!, { text: 'Mountain' })
  if (which === 'second') await openFigBytes(editor, await serializeDocument(editor))
  editor.select([original.id])
  await easySelection(editor, original.id)!.replacePicture(file)
  const target = createDesignEditor().editor
  onTestFinished(() => target.dispose())
  await openFigBytes(target, await serializeDocument(editor))
  if (which === 'second') await target.switchPage(copies.id)
  const copy = target.graph.getChildren(follows.id)[0]!
  expect(copy.fills[0]!.imageHash).toBe(editor.storeImage(png))
  expect(getAltText(copy).text).toBe('')
  expect(getAltText(target.graph.getChildren(own.id)[0]!).text).toBe('Mountain')
  editor.undoAction()
  if (which === 'second') await editor.switchPage(copies.id)
  expect(getAltText(editor.graph.getChildren(follows.id)[0]!).text).toBe('Lake in winter')
})

test('replacing a component picture removes the private description of its nested copy from the shared file', async () => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  pictureSized(1, 1)
  const inner = graph.createNode('COMPONENT', page.id)
  const original = graph.createNode('RECTANGLE', inner.id, { fills: [stillFramePaint(editor.storeImage(png.subarray(0, 20)))] })
  const outer = graph.createNode('COMPONENT', page.id)
  graph.createInstance(inner.id, outer.id)
  const instance = graph.createInstance(outer.id, page.id)!
  const independent = graph.createInstance(outer.id, page.id)!
  const nested = (root: SceneGraph, id = instance.id) => root.getChildren(root.getChildren(id)[0]!.id)[0]!
  const own = nested(graph, independent.id)
  editor.updateNodeWithUndo(own.id, { fills: [stillFramePaint(editor.storeImage(png.subarray(0, 30)))] }, 'Replace picture')
  setAltText(editor, own.id, { text: 'Mountain' })
  const text = '123 Example Street'
  setAltText(editor, nested(graph).id, { text })
  expect(getAltText(nested(graph)).text).toBe(text)
  editor.select([original.id])
  await easySelection(editor, original.id)!.replacePicture(file)
  expect.soft(getAltText(nested(graph)).text).toBe('')
  const recipient = createDesignEditor().editor
  onTestFinished(() => recipient.dispose())
  await openFigBytes(recipient, await serializeDocument(editor, true))
  expect(nested(recipient.graph).fills[0]!.imageHash).toBe(editor.storeImage(png))
  expect(recipient.graph.getNode(instance.id)!.pluginData.map(entry => entry.value)).not.toContain(text)
  expect(getAltText(nested(recipient.graph)).text).toBe('')
  expect(getAltText(nested(recipient.graph, independent.id)).text).toBe('Mountain')
  editor.undoAction()
  expect(getAltText(nested(graph)).text).toBe(text)
})

test.each([
  ['nested', 'original'], ['outer', 'original'], ['nested', 'replacement'], ['outer', 'replacement'],
])('sharing after replacing a reopened nested picture removes the %s description of the %s', async (where, fill) => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  pictureSized(1, 1)
  const inner = graph.createNode('COMPONENT', page.id)
  graph.createNode('RECTANGLE', inner.id, { fills: [stillFramePaint(editor.storeImage(png.subarray(0, 20)))] })
  const outer = graph.createNode('COMPONENT', page.id)
  graph.createInstance(inner.id, outer.id)
  const nested = graph.createInstance(inner.id, outer.id)!
  const source = () => editor.graph.getChildren(nested.id)[0]!
  if (fill === 'replacement') {
    editor.updateNodeWithUndo(source().id, { fills: [stillFramePaint(editor.storeImage(png.subarray(0, 30)))] }, 'Replace picture')
  }
  const instance = graph.createInstance(outer.id, page.id)!
  const independent = graph.createInstance(outer.id, page.id)!
  const copy = (index: number, id = instance.id) => editor.graph.getChildren(editor.graph.getChildren(id)[index]!.id)[0]!
  const own = () => copy(1, independent.id)
  editor.updateNodeWithUndo(own().id, { fills: [stillFramePaint(editor.storeImage(png.subarray(0, 40)))] }, 'Replace picture')
  setAltText(editor, own().id, { text: 'Pond' })
  const text = '123 Example Street'
  setAltText(editor, copy(0).id, { text: 'Mountain' })
  setAltText(editor, where === 'nested' ? source().id : copy(1).id, { text })
  await openFigBytes(editor, await serializeDocument(editor))
  expect(getAltText(copy(1)).text).toBe(text)
  expect(descriptions(editor.graph)).toContain(text)
  editor.select([source().id])
  await easySelection(editor, source().id)!.replacePicture(file)
  expect.soft(getAltText(copy(1)).text).toBe('')
  await openFigBytes(editor, await serializeDocument(editor, true))
  expect(copy(1).fills[0]!.imageHash).toBe(editor.storeImage(png))
  expect(getAltText(copy(0)).text).toBe('Mountain')
  expect(getAltText(own()).text).toBe('Pond')
  expect(own().fills[0]!.imageHash).toBe(editor.storeImage(png.subarray(0, 40)))
  expect(descriptions(editor.graph)).not.toContain(text)
  expect(getAltText(copy(1)).text).toBe('')
})

function nestedPicture() {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  pictureSized(1, 1)
  const inner = graph.createNode('COMPONENT', page.id)
  const original = graph.createNode('RECTANGLE', inner.id, { fills: [stillFramePaint(editor.storeImage(png.subarray(0, 20)))] })
  graph.createNode('RECTANGLE', inner.id, { x: 100, fills: [stillFramePaint(editor.storeImage(png.subarray(0, 30)))] })
  const outer = graph.createNode('COMPONENT', page.id)
  const nested = graph.createInstance(inner.id, outer.id)!
  const instance = graph.createInstance(outer.id, page.id)!
  const source = (index = 0) => editor.graph.getChildren(nested.id)[index]!
  const nestedCopy = () => editor.graph.getChildren(instance.id)[0]!
  const copy = () => editor.graph.getChildren(nestedCopy().id)[0]!
  function replace(id: string, picture = file) {
    editor.select([id])
    return easySelection(editor, id)!.replacePicture(picture)
  }
  return { editor, original, source, nestedCopy, copy, replace }
}

function descriptions(graph: SceneGraph) {
  return Array.from(graph.nodes.values()).flatMap(node => node.pluginData.map(entry => entry.value))
}

test.each([0, 1, 2])('replacing a nested picture clears a later outer description (extra reopens: %i)', async reopens => {
  const { editor, source, copy, replace } = nestedPicture()
  await replace(source().id, new File([png, '1'], 'First.png'))
  await openFigBytes(editor, await serializeDocument(editor))
  await replace(source().id, new File([png, '2'], 'Second.png'))
  expect.soft(copy().fills[0]!.imageHash).toBe(source().fills[0]!.imageHash)
  const text = '123 Example Street'
  setAltText(editor, copy().id, { text })
  for (let i = 0; i < reopens; i++) await openFigBytes(editor, await serializeDocument(editor))
  expect(getAltText(copy()).text).toBe(text)
  const previous = copy().fills[0]!.imageHash!
  expect(editor.graph.images.has(previous)).toBe(true)
  await replace(source().id)
  await openFigBytes(editor, await serializeDocument(editor, true))
  expect(copy().fills[0]!.imageHash).toBe(editor.storeImage(png))
  expect(editor.graph.images.has(previous)).toBe(false)
  expect(descriptions(editor.graph)).not.toContain(text)
})

async function copyInstanceToAnotherTab(editor: ReturnType<typeof createDesignEditor>['editor'], instance: SceneNode) {
  await readyToCopy()
  editor.select([instance.id])
  const taken = createLayerClipboard(editor).copy()!
  const target = createDesignEditor().editor
  onTestFinished(() => target.dispose())
  await createLayerClipboard(target).paste({ html: await taken.whole, text: taken.text, files: [] })
  return target
}

test.each(['original', 'replacement'])('copying a nested instance to another tab keeps a new outer description of the %s', async kind => {
  const { editor, nestedCopy, copy, source, replace } = nestedPicture()
  if (kind === 'replacement') await replace(source().id, new File([png, '1'], 'First.png'))
  await openFigBytes(editor, await serializeDocument(editor))
  if (kind === 'replacement') await replace(source().id)
  setAltText(editor, copy().id, { text: 'A lake' })
  const target = await copyInstanceToAnotherTab(editor, nestedCopy())
  const pasted = target.getSelectedNodes()[0]!
  const picture = target.graph.getChildren(pasted.id)[0]!
  expect.soft(getAltText(picture).text).toBe('A lake')
  expect(picture.fills[0]!.imageHash).toBe(source().fills[0]!.imageHash)
})

test('copying a nested instance to another tab cannot restore a cleared description', async () => {
  const { editor, original, source, nestedCopy, copy, replace } = nestedPicture()
  const text = '123 Example Street'
  setAltText(editor, source().id, { text })
  setAltText(editor, source(1).id, { text: 'Mountain' })
  await openFigBytes(editor, await serializeDocument(editor))
  expect(getAltText(copy()).text).toBe(text)
  await replace(original.id)
  expect(getAltText(copy()).text).toBe('')
  const target = await copyInstanceToAnotherTab(editor, nestedCopy())
  await openFigBytes(target, await serializeDocument(target, true))
  const pasted = target.graph.getChildren(target.state.currentPageId).find(node => node.type === 'INSTANCE')!
  expect(target.graph.getChildren(pasted.id)[0]!.fills[0]!.imageHash).toBe(editor.storeImage(png))
  expect(getAltText(target.graph.getChildren(pasted.id)[1]!).text).toBe('Mountain')
  expect(descriptions(target.graph)).not.toContain(text)
})

test.each(['Save as file', 'autosave'])('a replacement finishing during %s leaves the shared picture without its old description', async save => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const component = graph.createNode('COMPONENT', page.id)
  graph.createNode('RECTANGLE', component.id, { fills: [stillFramePaint(editor.storeImage(png.subarray(0, 20)))] })
  const instance = graph.createInstance(component.id, page.id)!
  const picture = () => editor.graph.getChildren(instance.id)[0]!
  const text = '123 Example Street'
  setAltText(editor, picture().id, { text })
  expect(getAltText(picture()).text).toBe(text)
  let writing!: Promise<Uint8Array>
  vi.stubGlobal('createImageBitmap', async () => {
    writing = serializeDocument(editor, save === 'Save as file')
    return { width: 1, height: 1, close() {} }
  })
  editor.select([picture().id])
  await easySelection(editor, picture().id)!.replacePicture(file)
  await openFigBytes(editor, await writing)
  if (save === 'autosave') await openFigBytes(editor, await serializeDocument(editor, true))
  expect(picture().fills[0]!.imageHash).toBe(editor.storeImage(png))
  expect(descriptions(editor.graph)).not.toContain(text)
})

test('a detached decorative picture used in a new component lets its replacement keep a description', async () => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  pictureSized(1, 1)
  const component = graph.createNode('COMPONENT', page.id)
  graph.createNode('RECTANGLE', component.id, { fills: [stillFramePaint(editor.storeImage(png.subarray(0, 20)))] })
  const detached = graph.createInstance(component.id, page.id)!
  setAltText(editor, detached.childIds[0]!, { decorative: true })
  const source = () => editor.graph.getChildren(detached.id)[0]!
  const marker = { pluginId: DESIGN_PLUGIN_ID, key: 'alt-override', value: '1' }
  expect(source().pluginData).toContainEqual(marker)
  editor.select([detached.id])
  editor.detachInstance()
  editor.createComponentFromSelection()
  const instance = graph.createInstance(detached.id, page.id)!
  const picture = () => editor.graph.getChildren(instance.id)[0]!
  expect(getAltText(picture()).decorative).toBe(true)
  editor.select([picture().id])
  await easySelection(editor, picture().id)!.replacePicture(file)
  setAltText(editor, picture().id, { text: 'A duck' })
  for (let i = 0; i < 2; i++) {
    await openFigBytes(editor, await serializeDocument(editor, true))
    expect.soft(getAltText(picture())).toEqual({ text: 'A duck', decorative: false })
    expect(getAltText(source()).decorative).toBe(true)
    expect.soft(source().pluginData).not.toContainEqual(marker)
  }
})

test('replacing a picture clears the description saved on the instance, even with a decorative original', async () => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  pictureSized(1, 1)
  const component = graph.createNode('COMPONENT', page.id)
  const original = graph.createNode('RECTANGLE', component.id, { fills: [stillFramePaint(editor.storeImage(png))] })
  setAltText(editor, original.id, { decorative: true })
  const instance = graph.createInstance(component.id, page.id)!
  const id = instance.childIds[0]!
  setAltText(editor, id, { text: 'Old picture' })
  editor.select([id])
  await easySelection(editor, id)!.replacePicture(file)
  const saved = async () => {
    const target = createDesignEditor().editor
    onTestFinished(() => target.dispose())
    await openFigBytes(target, await serializeDocument(editor))
    return getAltText(target.graph.getChildren(instance.id)[0]!)
  }
  expect(await saved()).toEqual({ text: '', decorative: false })
  editor.undoAction()
  expect(await saved()).toEqual({ text: 'Old picture', decorative: false })
})

test('bad bytes, a decode error or a stale target store nothing and keep Redo', async () => {
  const { editor, graph, slot, text, group, select } = fixture()
  select(slot.id).setColour('#fff000')
  editor.undoAction()
  const redo = editor.undo.peekRedo()
  const before = structuredClone(slot)
  const controls = select(slot.id)
  vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValueOnce(new Error('decode failed')).mockResolvedValue({ close() {} }))
  await expect(controls.replacePicture(new File(['broken'], 'bad.jpg', { type: 'image/jpeg' }))).rejects.toThrow()
  await expect(controls.replacePicture(file)).rejects.toThrow('decode failed')
  const pending = controls.replacePicture(file)
  select(text.id)
  await pending
  const locked = select(slot.id).replacePicture(file)
  graph.updateNode(group.id, { locked: true })
  await locked
  expect(easySelection(editor, slot.id)).toBeNull()
  expect(slot).toEqual(before)
  expect(graph.images.size).toBe(0)
  expect(editor.undo.peekRedo()).toEqual(redo)
  expect(editor.undo.canUndo).toBe(false)
})

test('Uploads adds a picture whole in the middle of the view, as one step', async () => {
  const { editor, graph } = fixture()
  editor.setViewportSize(800, 600)
  editor.state.panX = -1600
  editor.state.zoom = 2
  pictureSized(1000, 500)
  await addPicture(editor, file)
  // The view is 400 × 300 px of the page around 1000, 150: beside the design, so on the page itself.
  const added = editor.getSelectedNode()!
  expect(added).toMatchObject({ type: 'RECTANGLE', name: 'Cover', parentId: editor.state.currentPageId, x: 800, y: 50, width: 400, height: 200 })
  expect(graph.images.get(added.fills[0]!.imageHash!)).toEqual(new Uint8Array(png))
  expect(editor.undo.stacks.undo.map(step => step.label)).toEqual(['Add picture Cover.png'])
  editor.undoAction()
  expect(graph.getNode(added.id)).toBeUndefined()
})

test('Uploads accepts an iPhone photo turned to JPEG (.heic) and a camera photo (image.jpg)', async () => {
  const jpeg = new Uint8Array([
    0xff, 0xd8, 0xff, 0xdb, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 1, 0x2c, 1, 0x90, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0, 0xff, 0xd9,
  ])
  for (const [name, expected] of [['IMG_1234.HEIC', 'IMG_1234'], ['image.jpg', 'image']] as const) {
    const { editor } = fixture()
    editor.setViewportSize(800, 600)
    pictureSized(400, 300)
    await addPicture(editor, new File([jpeg], name, { type: 'image/jpeg' }))
    expect(editor.getSelectedNode()).toMatchObject({ type: 'RECTANGLE', name: expected })
  }
})

test('a picture added over a design goes on top of it, outside its layout', async () => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  editor.setViewportSize(800, 600)
  const design = graph.createNode('FRAME', page.id, { x: 100, y: 100, width: 600, height: 400, layoutMode: 'VERTICAL', primaryAxisSizing: 'FIXED', counterAxisSizing: 'FIXED' })
  const card = graph.createNode('FRAME', design.id, { width: 600, height: 400 })
  pictureSized(4000, 3000)
  await addPicture(editor, file)
  expect(editor.getSelectedNode()).toMatchObject({ parentId: design.id, layoutPositioning: 'ABSOLUTE', x: 34, y: 0, width: 533, height: 400 })
  expect(card).toMatchObject({ x: 0, y: 0, width: 600, height: 400 })
  graph.updateNode(design.id, { locked: true })
  expect(placeAt(editor, { x: 400, y: 300 })).toEqual({ x: 400, y: 300, parentId: page.id, layoutPositioning: 'AUTO' })
})

test('a picture stays whole inside a design that is not in the middle of the view', async () => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  editor.setViewportSize(800, 600)
  // The view's middle is at 400, 300: 300, 200 in the design, whose own is at 250, 250.
  const design = graph.createNode('FRAME', page.id, { x: 100, y: 100, width: 500, height: 500 })
  pictureSized(2000, 2000)
  await addPicture(editor, file)
  expect(editor.getSelectedNode()).toMatchObject({ parentId: design.id, x: 0, y: 0, width: 500, height: 500 })
  pictureSized(450, 100)
  await addPicture(editor, file)
  expect(editor.getSelectedNode()).toMatchObject({ x: 50, y: 150, width: 450, height: 100 })
})

test('a design in a group is still the design, and one inside a component is left alone', () => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const inside = (type: 'GROUP' | 'SECTION' | 'COMPONENT', x: number) => {
    const holder = graph.createNode(type, page.id, { x, width: 200, height: 200 })
    return graph.createNode('FRAME', holder.id, { width: 200, height: 200 })
  }
  for (const [type, x] of [['GROUP', 0], ['SECTION', 300]] as const) {
    const design = inside(type, x)
    graph.createNode('FRAME', design.id, { width: 200, height: 200 })
    expect(placeAt(editor, { x: x + 50, y: 60 })).toEqual({ x: 50, y: 60, parentId: design.id, layoutPositioning: 'AUTO' })
  }
  inside('COMPONENT', 600)
  expect(placeAt(editor, { x: 650, y: 60 })).toMatchObject({ x: 650, y: 60, parentId: page.id })
})

test('a picture goes on top of a design that draws its first layer on top, and Undo and Redo keep the order', async () => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  editor.setViewportSize(800, 600)
  const design = graph.createNode('FRAME', page.id, { width: 800, height: 600, layoutMode: 'VERTICAL', itemReverseZIndex: true,
    primaryAxisSizing: 'FIXED', counterAxisSizing: 'FIXED' })
  const cards = [1, 2].map(() => graph.createNode('RECTANGLE', design.id, { width: 800, height: 300 }).id)
  pictureSized(100, 100)
  await addPicture(editor, file)
  const picture = editor.getSelectedNode()!.id
  const order = [cards[1], cards[0], picture]
  expect(layersOf(editor, design.id).map(layer => layer.id)).toEqual(order)
  editor.undoAction()
  expect(design.childIds).toEqual(cards)
  editor.redoAction()
  expect(layersOf(editor, design.id).map(layer => layer.id)).toEqual(order)
  expect(cards.map(id => graph.getNode(id)!.y)).toEqual([0, 300])
})

test('words start large enough to read, black or white by what the canvas shows where they go', async () => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const design = graph.createNode('FRAME', page.id, { width: 1080, height: 1920, fills: [colorToFill('#101820')] })
  const [dark, light] = [colorToFill('#101820'), colorToFill('#ffffff')]
  const card = (y: number, fills: SceneNode['fills'], type: 'RECTANGLE' | 'ELLIPSE' = 'RECTANGLE') =>
    graph.createNode(type, design.id, { y, width: 400, height: 200, fills })
  card(200, [light])
  graph.createNode('TEXT', design.id, { y: 200, text: 'Bake sale', width: 400, height: 200, fontSize: 60, fills: [dark] })
  graph.updateNode(card(400, [{ ...gradient, opacity: 1, gradientTransform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 },
    gradientStops: [{ position: 0, color: dark.color }, { position: 1, color: light.color }] }]).id, { width: 1080 })
  card(600, [light], 'ELLIPSE')
  card(800, [light])
  card(800, [dark, { ...light, opacity: 0.2 }])
  const picture = card(1000, [])
  const ink = (x: number, y: number) => {
    const { fontSize, fills } = startingStyle(editor, design.id, { x, y })
    return [fontSize, fills?.[0]?.color.r]
  }
  expect(ink(50, 100)).toEqual([60, undefined])
  await withHeadlessExport(async (renderer, kit) => {
    const paper = kit.MakeSurface(2, 2)!
    paper.getCanvas().clear(kit.WHITE)
    graph.updateNode(picture.id, { fills: [stillFramePaint(editor.storeImage(paper.makeImageSnapshot().encodeToBytes()!))] })
    await renderer.prepareForExport(graph, page.id, [design.id])
    editor.setCanvasKit(kit, renderer)
    const [black, white] = [[60, 0], [60, 1]]
    expect({ design: ink(50, 100), card: ink(50, 300), gradient: [ink(50, 500), ink(850, 500)], besideAnEllipse: ink(380, 620),
      overlay: ink(50, 900), picture: ink(50, 1100) })
      .toEqual({ design: white, card: black, gradient: [white, black], besideAnEllipse: white, overlay: white, picture: black })
    expect(startingStyle(editor, page.id, { x: 3000, y: 0 })).toEqual({ fills: [colorToFill('#000000')] })
    graph.updateNode(design.id, { width: 90, height: 90 })
    expect(startingStyle(editor, design.id, { x: 0, y: 0 }).fontSize).toBe(12)
    editor.removeCanvasRenderer(renderer)
  })
})

test('pasted words are black or white by what is behind the first of them', async () => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const { x, y } = viewportCentre(editor)
  const design = graph.createNode('FRAME', page.id, { x: x - 540, y: y - 540, width: 1080, height: 1080, fills: [colorToFill('#ffffff')] })
  graph.createNode('RECTANGLE', design.id, { width: 500, height: 1080, fills: [colorToFill('#101820')] })
  await withHeadlessExport(async (renderer, kit) => {
    await renderer.prepareForExport(graph, page.id, [design.id])
    editor.setCanvasKit(kit, renderer)
    await createLayerClipboard(editor).paste({ html: '', text: 'Every Saturday morning until May', files: [] })
    editor.removeCanvasRenderer(renderer)
  })
  const words = editor.getSelectedNode()!
  expect([words.type, words.parentId, words.fontSize, words.fills[0]!.color.r]).toEqual(['TEXT', design.id, 60, 1])
  expect(words.x).toBeLessThan(300)
  expect(Math.abs(words.x + words.width / 2 - 540)).toBeLessThanOrEqual(1)
})

/** An editor that takes typing without a canvas, and a design whose first layer is drawn on top. */
function typist() {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  enableTyping(editor)
  const design = graph.createNode('FRAME', page.id, { width: 1080, height: 1080, layoutMode: 'VERTICAL', itemReverseZIndex: true,
    primaryAxisSizing: 'FIXED', counterAxisSizing: 'FIXED' })
  const cards = [1, 2].map(() => graph.createNode('RECTANGLE', design.id, { width: 1080, height: 540 }))
  computeAllLayouts(graph, page.id)
  function type(words: string) {
    const node = graph.getNode(editor.state.editingTextId!)!
    editor.textEditor!.insert(words, node)
    editor.updateTextEditNode(node.id, { text: editor.textEditor!.state!.text })
  }
  const steps = () => editor.undo.stacks.undo.map(step => step.label)
  return { editor, graph, design, cards, type, steps }
}

test('a new text and the words typed into it are one Undo step, on top of the design, and move nothing', () => {
  const { editor, design, cards, type, steps } = typist()
  editor.select([cards[0]!.id])
  startText(editor, { x: 100, y: 200 })
  const id = editor.state.editingTextId!
  expect(editor.graph.getNode(id)).toMatchObject({ parentId: design.id, x: 100, y: 164, fontSize: 60, layoutPositioning: 'ABSOLUTE' })
  expect(layersOf(editor, design.id).at(-1)!.id).toBe(id)
  type('Open ')
  type('late')
  easySelection(editor, id)!.setSize(80)
  expect(steps()).toEqual(['Add text', 'Font size 80 px'])
  expect(cards.map(({ y }) => y)).toEqual([0, 540])
  editor.undoAction()
  editor.undoAction()
  expect(design.childIds).toEqual(cards.map(({ id }) => id))
  expect([...editor.state.selectedIds]).toEqual([cards[0]!.id])
  editor.redoAction()
  expect(editor.graph.getNode(id)).toMatchObject({ text: 'Open late', fontSize: 60 })
  editor.undoAction()
  startText(editor, { x: 100, y: 200 })
  type('Closed')
  editor.undoAction()
  expect([design.childIds.length, editor.state.editingTextId, steps().length]).toEqual([2, null, 0])
})

test('a text left empty goes again without a step, and what is typed as another design opens stays out of its history', () => {
  const { editor, design, cards, type, steps } = typist()
  editor.updateNodeWithUndo(cards[0]!.id, { opacity: 0.5 }, 'Opacity')
  editor.select([cards[0]!.id])
  for (const words of ['', ' ']) {
    startText(editor)
    if (words) type(words)
    editor.commitTextEdit()
    expect(design.childIds).toHaveLength(2)
    expect(steps()).toEqual(['Opacity'])
    expect([...editor.state.selectedIds]).toEqual([cards[0]!.id])
  }
  startText(editor)
  type('Open late')
  editor.replaceGraph(new SceneGraph())
  editor.commitTextEdit()
  editor.createShape('RECTANGLE', 0, 0, 10, 10)
  expect(steps()).toEqual(['Create rectangle'])
})

test('what is added or redone while a text is typed is no part of it, and Undo takes back an empty one alone', () => {
  const { editor, graph, design, cards, type, steps } = typist()
  const add = () => addOnTop(editor, 'Add logo.png', [{ width: 90, height: 60, make: (parentId, place) => graph.createNode('RECTANGLE', parentId, place) }], { x: 500, y: 500 })
  const inside = () => design.childIds.filter(id => !cards.some(card => card.id === id)).map(id => graph.getNode(id)!.text || graph.getNode(id)!.type)
  startText(editor)
  add()
  expect(editor.state.editingTextId).toBeTruthy()
  editor.commitTextEdit()
  expect([inside(), steps()]).toEqual([['RECTANGLE'], ['Add logo.png']])
  editor.undoAction()
  startText(editor)
  type('Open')
  add()
  type(' late')
  editor.commitTextEdit()
  expect(steps()).toEqual(['Add text', 'Add logo.png', 'Edit text'])
  editor.undoAction()
  editor.undoAction()
  expect(inside()).toEqual(['Open'])
  editor.undoAction()
  expect(inside()).toEqual([])
  editor.redoAction()
  startText(editor)
  editor.undoAction()
  expect([editor.state.editingTextId, inside(), editor.undo.canRedo]).toEqual([null, ['Open'], true])
  editor.undoAction()
  startText(editor)
  editor.redoAction()
  editor.commitTextEdit()
  expect([inside(), steps()]).toEqual([['Open'], ['Add text']])
})

test('discarding empty Easy text keeps a picture description as a single undo step', () => {
  const { editor, graph, design, steps } = typist()
  const picture = graph.createNode('RECTANGLE', design.id, { fills: [photo] })
  startText(editor)
  const empty = editor.state.editingTextId!
  setAltText(editor, picture.id, { text: 'A' }, 'description')
  setAltText(editor, picture.id, { text: 'A duck' }, 'description')
  expect(editor.state.editingTextId).toBe(empty)
  editor.commitTextEdit()
  expect(graph.getNode(empty)).toBeUndefined()
  expect(getAltText(picture).text).toBe('A duck')
  expect(steps()).toEqual(['Update alt text'])
  editor.undoAction()
  expect(getAltText(picture).text).toBe('')
  editor.redoAction()
  expect(getAltText(picture).text).toBe('A duck')
  expect(graph.getNode(empty)).toBeUndefined()
})

test('a font, size and colour chosen before the first letter are those of the words then typed', async () => {
  const { editor, type, steps } = typist()
  vi.spyOn(fontManager, 'loadFont').mockResolvedValue(new ArrayBuffer(1))
  startText(editor)
  const id = editor.state.editingTextId!
  await easySelection(editor, id)!.setFont('Poppins')
  easySelection(editor, id)!.setSize(80)
  easySelection(editor, id)!.setColour('#ff0000')
  expect(editor.state.editingTextId).toBe(id)
  type('Open late')
  editor.commitTextEdit()
  expect(editor.graph.getNode(id)).toMatchObject({ text: 'Open late', fontFamily: 'Poppins', fontSize: 80, fills: [{ color: { r: 1, g: 0, b: 0 } }] })
  expect(steps()).toEqual(['Add text'])
})

test('the keys Easy view holds back are those of tools it does not show', () => {
  expect(hiddenToolKeys).toEqual(expect.arrayContaining(['R', 'O', 'F', 'P', 'Shift+P', 'C', 'I', 'S', 'X']))
  for (const key of ['V', 'H', 'T']) expect(hiddenToolKeys).not.toContain(key)
})

test.each(['picture', 'replacement', 'font'])('a %s chosen while the design is being saved goes in once that is done', async (what) => {
  const { editor, graph, text, slot, select } = fixture()
  vi.spyOn(fontManager, 'loadFont').mockResolvedValue(new ArrayBuffer(1))
  pictureSized(10, 10)
  const start = { picture: () => addPicture(editor, file), replacement: () => select(slot.id).replacePicture(file),
    font: () => select(text.id).setFont('Poppins') }[what]!
  const layers = graph.nodes.size
  const pending = start()
  editor.setReadOnly(true)
  await new Promise(resolve => setTimeout(resolve, 50))
  expect(editor.undo.canUndo).toBe(false)
  editor.setReadOnly(false)
  await pending
  expect(editor.undo.canUndo).toBe(true)
  expect(graph.nodes.size - layers).toBe(what === 'picture' ? 1 : 0)
})

test('keys that change layers leave locked ones out, and do nothing when only locked ones are selected', () => {
  const { editor, graph, group, text, slot } = fixture()
  expect(layerKeys).toEqual(expect.arrayContaining(['Backspace', 'Delete', '5', ']', 'Mod+D', 'Shift+H', 'Mod+Shift+H']))
  expect(layerKeys).not.toEqual(expect.arrayContaining(['Enter']))
  for (const key of ['Tab', 'Mod+A', 'Mod+Shift+L']) expect(layerKeys).not.toContain(key)
  graph.updateNode(slot.id, { locked: true })
  editor.select([text.id, slot.id])
  expect(skipLocked(editor)).toBe(false)
  expect([...editor.state.selectedIds]).toEqual([text.id])
  graph.updateNode(group.id, { locked: true })
  expect(skipLocked(editor)).toBe(true)
  expect([...editor.state.selectedIds]).toEqual([text.id])
  editor.select([])
  expect(skipLocked(editor)).toBe(false)
})

test('cancelling a pending face or picture discards the result before storage or history', async () => {
  const { graph, editor, text, slot, select } = fixture()
  vi.spyOn(fontManager, 'loadFont').mockResolvedValue(new ArrayBuffer(1))
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ close() {} }))
  const request = new AbortController()
  const font = select(text.id).setFont('Poppins', request.signal)
  request.abort()
  await font
  expect(text.fontFamily).toBe('Inter')
  const before = structuredClone(slot)
  const replacement = new AbortController()
  const pending = select(slot.id).replacePicture(file, replacement.signal)
  replacement.abort()
  await pending
  expect(slot).toEqual(before)
  expect(graph.images.size).toBe(0)
  expect(editor.undo.canUndo).toBe(false)
})

test('colour and picture controls edit what shows, not a fill hidden under an opaque one', () => {
  const { editor, graph, group, select } = fixture()
  const top = colorToFill('#00ff00')
  const covered = graph.createNode('FRAME', group.id, { fills: [photo, colorToFill('#ff0000'), top] })
  const controls = select(covered.id)
  expect(controls.colour).toBe('#00FF00')
  expect(controls.canReplace).toBe(false)
  controls.setColour('#0000ff')
  expect(covered.fills[2]?.color).toEqual(colorToFill('#0000ff').color)
  expect(covered.fills[1]?.color).toEqual(colorToFill('#ff0000').color)
  // The test's own picture has no transparency; a see-through or fitted one leaves the colour under it in sight.
  const opaque = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64'))
  const over = (bytes: Uint8Array, imageScaleMode: 'FILL' | 'FIT') => graph.createNode('RECTANGLE', group.id, { width: 90, height: 30,
    fills: [ink, { ...photo, imageHash: editor.storeImage(bytes), opacity: 1, imageScaleMode }] })
  expect(select(over(opaque, 'FILL').id).colour).toBeUndefined()
  expect(select(over(opaque, 'FIT').id).colour).toBe('#112233')
  expect(select(over(new Uint8Array(png), 'FILL').id).colour).toBe('#112233')
  const clear = graph.createNode('RECTANGLE', group.id, { fills: [ink, { ...top, opacity: 0 }] })
  expect(select(clear.id).colour).toBe('#112233')
  // A drawing whose parts have colours of their own shows none of its layer's.
  const region = { windingRule: 'NONZERO' as const, loops: [], fills: [top] }
  const drawing = graph.createNode('VECTOR', group.id, { fills: [ink, photo], vectorNetwork: { vertices: [], segments: [], regions: [region] } })
  expect(select(drawing.id)).toMatchObject({ colour: undefined, canReplace: false })
})

test('a picture that fills a text can be replaced only while a character shows it', () => {
  const { graph, group, select } = fixture()
  const own = (start: number, length: number) => ({ start, length, style: { fills: [colorToFill('#123456')] } })
  const text = graph.createNode('TEXT', group.id, { text: 'Bake sale', fills: [photo], styleRuns: [own(0, 4)] })
  expect(select(text.id).canReplace).toBe(true)
  graph.updateNode(text.id, { styleRuns: [own(0, 4), own(4, 5)] })
  expect(select(text.id)).toMatchObject({ canReplace: false, colour: '#123456' })
})

test('a Display P3 document shows and stores the same colour', () => {
  const { graph, group, select } = fixture()
  graph.documentColorSpace = 'display-p3'
  const shape = graph.createNode('RECTANGLE', group.id, { fills: [colorToFill('#000000')] })
  select(shape.id).setColour('#ff0000')
  expect(shape.fills[0]?.color.r).toBeCloseTo(0.9175, 3)
  expect(shape.fills[0]?.color.g).toBeCloseTo(0.2003, 3)
  expect(select(shape.id).colour).toBe('#FF0000')
})

test.each(['cancelled', 'replaced'])('an upload %s during a slow read adds nothing', async (how) => {
  const { editor, graph } = fixture()
  const page = graph.getPages()[0]!
  pictureSized(1, 1)
  const slow = new File([png], 'Cover.png', { type: 'image/png' })
  const read = Promise.withResolvers<ArrayBuffer>()
  slow.arrayBuffer = () => read.promise
  const request = new AbortController()
  const pending = addPicture(editor, slow, request.signal)
  const other = createDesignEditor()
  if (how === 'cancelled') request.abort()
  else editor.replaceGraph(other.graph)
  const layers = editor.graph.nodes.size
  read.resolve(new Uint8Array(png).buffer)
  await pending
  expect(editor.graph.nodes.size).toBe(layers)
  expect(graph.getChildren(page.id)).toHaveLength(1)
  expect(editor.graph.images.size).toBe(0)
})
