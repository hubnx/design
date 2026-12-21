import { fontManager } from '@open-pencil/core/text'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { stillFramePaint } from '@open-pencil/scene-graph/paints'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import { createDesignEditor } from './index.ts'
import { addPicture, easySelection, localFonts } from './easy.ts'
import { fontCatalogue } from './font-catalogue.ts'

const ink = { ...colorToFill('#11223380'), opacity: 0.75 }
const gradient = { ...ink, type: 'GRADIENT_LINEAR' as const, gradientStops: [
  { position: 0, color: ink.color }, { position: 1, color: colorToFill('#abcdef').color },
] }
const photo = { ...stillFramePaint('old'), imageScaleMode: 'FIT' as const, opacity: 0.5 }
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
const file = new File([png], 'Cover.png', { type: 'image/png' })

function fixture() {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const outer = graph.createNode('FRAME', page.id)
  const group = graph.createNode('FRAME', outer.id, { width: 600, height: 300 })
  const text = graph.createNode('TEXT', group.id, {
    text: 'Bake sale', fontFamily: 'Inter', fontWeight: 700, italic: true, fontSize: 18,
    styleRuns: [{ start: 0, length: 4, style: { fontFamily: 'Lora', fontSize: 12, fills: [colorToFill('#123456')] } }],
    fills: [photo, ink, colorToFill('#abcabc')],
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

test('family, size and colour are separate named steps and preserve mixed styles, alpha and other paints', async () => {
  const { editor, text, select } = fixture()
  const before = structuredClone(text)
  const load = vi.spyOn(fontManager, 'loadFont').mockResolvedValue(new ArrayBuffer(1))
  expect(localFonts).toEqual(expect.arrayContaining(['Inter', ...Object.keys(fontCatalogue)]))
  const controls = select(text.id)
  expect(controls.colour).toBe('#112233')
  const pending = controls.setFont('Poppins')
  expect(text.fontFamily).toBe('Inter')
  expect(load).toHaveBeenCalledWith('Poppins', 'Bold Italic')
  await pending
  controls.setSize(32)
  controls.setColour('#FE8062')
  const labels = ['Font Poppins', 'Font size 32 px', 'Colour #FE8062']
  expect(editor.undo.stacks.undo.map(step => step.label)).toEqual(labels)
  const after = structuredClone(text)
  expect(after).toMatchObject({ fontFamily: 'Poppins', fontWeight: 700, italic: true, fontSize: 32, styleRuns: before.styleRuns })
  expect(text.fills).toEqual([photo, { ...ink, color: { ...colorToFill('#FE8062').color, a: ink.color.a } }, before.fills[2]])
  editor.undoAction()
  expect(text.fills).toEqual(before.fills)
  editor.undoAction()
  expect(text.fontSize).toBe(18)
  editor.undoAction()
  expect(text.fontFamily).toBe('Inter')
  for (const label of labels) {
    expect(editor.undo.peekRedo()?.label).toBe(label)
    editor.redoAction()
  }
  expect(text).toEqual(after)
})

test('a missing or rejected font and a changed selection leave the layer and history untouched', async () => {
  const { editor, text, slot, select } = fixture()
  const before = structuredClone(text)
  vi.spyOn(fontManager, 'loadFont').mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(new ArrayBuffer(1))
  const controls = select(text.id)
  await expect(controls.setFont('Poppins')).rejects.toThrow('Poppins')
  await expect(controls.setFont('Poppins')).rejects.toThrow('offline')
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
    fills: [ink, paint, colorToFill('#fefefe')] })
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

test('Uploads places a picture at the centre of the view through the engine', async () => {
  const { editor } = fixture()
  editor.setViewportSize(800, 600)
  editor.state.panX = 40
  editor.state.zoom = 2
  const place = vi.spyOn(editor, 'placeFiles').mockResolvedValueOnce(true).mockResolvedValueOnce(false)
  await addPicture(editor, file)
  expect(place).toHaveBeenCalledWith([file], 180, 150)
  await expect(addPicture(editor, file)).rejects.toThrow('place')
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
