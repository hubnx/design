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
  expect(text.fills).toEqual([photo, before.fills[1], { ...ink, color: { ...colorToFill('#FE8062').color, a: ink.color.a } }])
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
  expect(place).toHaveBeenCalledWith([expect.objectContaining({ name: 'Cover.png' })], 180, 150)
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

test('colour and picture controls edit what shows, not a fill hidden under an opaque one', () => {
  const { graph, group, select } = fixture()
  const top = colorToFill('#00ff00')
  const covered = graph.createNode('FRAME', group.id, { fills: [photo, colorToFill('#ff0000'), top] })
  const controls = select(covered.id)
  expect(controls.colour).toBe('#00FF00')
  expect(controls.canReplace).toBe(false)
  controls.setColour('#0000ff')
  expect(covered.fills[2]?.color).toEqual(colorToFill('#0000ff').color)
  expect(covered.fills[1]?.color).toEqual(colorToFill('#ff0000').color)
  const behind = graph.createNode('RECTANGLE', group.id, { fills: [ink, { ...photo, opacity: 1, imageScaleMode: 'FILL' }] })
  expect(select(behind.id).colour).toBeUndefined()
  const clear = graph.createNode('RECTANGLE', group.id, { fills: [ink, { ...top, opacity: 0 }] })
  expect(select(clear.id).colour).toBe('#112233')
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
  const size = () => ({ width: () => 1, height: () => 1, delete() {} })
  const [kit, renderer] = [{ MakeImageFromEncoded: size }, {}] as unknown as Parameters<typeof editor.setCanvasKit>
  editor.setCanvasKit(kit, renderer)
  editor.removeCanvasRenderer(renderer)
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
