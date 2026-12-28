import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { createCanvasKitRasterCodec, headlessRenderer } from '@open-pencil/core/io/formats/raster'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { imageHeader } from '@open-pencil/scene-graph/images'
import { stillFramePaint } from '@open-pencil/scene-graph/paints'
import { PNG } from 'pngjs'
import { expect, onTestFinished, test, vi } from 'vitest'
import { createDesignEditor, exportDesign, getAltText, openFigBytes, serializeDocument, setAltText } from './index.ts'
import { pictureTarget, adjustPicture } from './picture-adjustments.ts'

const ink = colorToFill('#264875')
const gradient = { ...ink, type: 'GRADIENT_LINEAR' as const, gradientStops: [
  { position: 0, color: ink.color }, { position: 1, color: colorToFill('#abcdef').color },
] }
const ready = { canvasReady: true }

function fixture() {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => { vi.restoreAllMocks(); editor.dispose() })
  const png = new PNG({ width: 2, height: 2 })
  for (let i = 0; i < 16; i += 4) png.data.set([160, 70, 36, 255], i)
  const bytes = new Uint8Array(PNG.sync.write(png))
  const photo = stillFramePaint(editor.storeImage(bytes))
  const frame = graph.createNode('FRAME', page.id, { width: 40, height: 40 })
  const picture = graph.createNode('RECTANGLE', frame.id, { name: 'Dog', width: 40, height: 40, fills: [gradient, photo] })
  editor.select([picture.id])
  return { editor, graph, frame, picture, photo, bytes: bytes.slice() }
}

test('SVG warns that a desaturated picture keeps its original colour, until Reset', async () => {
  const { editor } = fixture()
  adjustPicture(editor, pictureTarget(editor, ready)!, { ...ready, field: 'saturation', value: -100 })
  const svg = () => exportDesign(editor, { format: 'svg', scope: 'page' })
  const result = await svg()
  expect(result.data).toContain('<image')
  expect(result.warnings.join()).toMatch(/picture adjustments.*PNG/i)
  adjustPicture(editor, pictureTarget(editor, ready)!, ready)
  expect((await svg()).warnings).toEqual([])
})

test('typing Contrast 10 again after a save and reopen leaves the original fraction and history alone', async () => {
  const { editor } = fixture()
  const ten = () => adjustPicture(editor, pictureTarget(editor, ready)!, { ...ready, field: 'contrast', value: 10 })
  ten()
  expect(editor.undo.canUndo).toBe(true)
  await openFigBytes(editor, await serializeDocument(editor))
  const dog = editor.graph.getAllNodes().find(node => node.name === 'Dog')!
  editor.select([dog.id])
  const paint = dog.fills[1]
  expect(paint.filters?.contrast).toBeCloseTo(0.1)
  ten()
  expect(editor.undo.canUndo).toBe(false)
  expect(dog.fills[1]).toBe(paint)
})

test('a picture with only its PNG header needs replacement and cannot record adjustments', async () => {
  const { editor, graph, picture, bytes } = fixture()
  const renderer = await headlessRenderer()
  vi.spyOn(editor, 'renderer', 'get').mockReturnValue(renderer)
  const broken = bytes.slice(0, 33)
  expect(imageHeader(broken)).toMatchObject({ width: 2, height: 2 })
  expect(createCanvasKitRasterCodec(renderer.ck).decode(broken)).toBeNull()
  graph.updateNode(picture.id, { fills: [stillFramePaint(editor.storeImage(broken))] })
  const target = pictureTarget(editor, ready)!
  adjustPicture(editor, target, { ...ready, field: 'contrast', value: 10 })
  expect(target.reason).toContain('Choose Replace picture.')
  expect(editor.undo.canUndo).toBe(false)
})

test('a pre-adjustment picture over a gradient changes downloaded pixels and reopens with the same source', async () => {
  const { editor, bytes } = fixture()
  const original = await serializeDocument(editor)
  const open = async (file: Uint8Array) => {
    expect(await openFigBytes(editor, file)).toBe(true)
    const dog = editor.graph.getAllNodes().find(node => node.name === 'Dog')!
    editor.select([dog.id])
    expect(dog.fills[0].type).toBe('GRADIENT_LINEAR')
    expect(editor.graph.images.get(dog.fills[1].imageHash!)).toEqual(bytes)
    return dog
  }
  const dog = await open(original)
  expect(dog.fills[1].filters?.exposure ?? 0).toBe(0)
  vi.spyOn(editor, 'renderer', 'get').mockReturnValue(await headlessRenderer())
  const codec = createCanvasKitRasterCodec(await getCanvasKit())
  async function pixel() {
    const { data } = await exportDesign(editor, { format: 'png', scope: 'page' })
    const image = codec.decode(data as Uint8Array)!
    const offset = (20 * image.width + 20) * 4
    return Array.from(image.data.slice(offset, offset + 3))
  }
  let before = await pixel()
  expect(before[0]).toBeGreaterThan(before[1])
  for (const [field, value] of [['exposure', 25], ['contrast', 35], ['saturation', -100]] as const) {
    adjustPicture(editor, pictureTarget(editor, ready)!, { ...ready, field, value })
    const after = await pixel()
    expect(after).not.toEqual(before)
    before = after
  }
  expect(new Set(before).size).toBe(1)
  const restored = await open(await serializeDocument(editor))
  const filters = restored.fills[1].filters!
  expect(filters.exposure).toBeCloseTo(0.25)
  expect(filters.contrast).toBeCloseTo(0.35)
  expect(filters.saturation).toBeCloseTo(-1)
  expect(await pixel()).toEqual(before)
})

test('only the top seen picture changes, preserving imported crop, opacity, exact fractions, alt text and siblings', async () => {
  const { editor, graph, frame, picture, photo } = fixture()
  const crop = { ...photo, imageScaleMode: 'CROP' as const, blendMode: 'MULTIPLY' as const, opacity: 0.6,
    imageTransform: { m00: 0.5, m01: 0, m02: 0.25, m10: 0, m11: 0.5, m12: 0.25 },
    filters: { temperature: -0.32, exposure: 0.123456, saturation: -0.72345 } }
  graph.updateNode(picture.id, { opacity: 0.7, fills: [gradient, photo, crop, { ...photo, visible: false }] })
  graph.createNode('RECTANGLE', frame.id, { name: 'Cat', fills: [photo] })
  setAltText(editor, picture.id, { text: 'Dog playing' })
  await openFigBytes(editor, await serializeDocument(editor))
  const dog = editor.graph.getAllNodes().find(node => node.name === 'Dog')!
  const cat = editor.graph.getAllNodes().find(node => node.name === 'Cat')!
  editor.select([dog.id])
  const [under, lower, top, hidden] = structuredClone(dog.fills)
  expect(top.imageScaleMode).toBe('CROP')
  expect(top.filters!.temperature).toBeCloseTo(-0.32)
  expect(top.opacity).not.toEqual(dog.opacity)
  const sibling = structuredClone(cat.fills)
  adjustPicture(editor, pictureTarget(editor, ready)!, { ...ready, field: 'contrast', value: -40 })
  expect(dog.fills).toEqual([under, lower, { ...top, filters: { ...top.filters, contrast: -0.4 } }, hidden])
  adjustPicture(editor, pictureTarget(editor, ready)!, ready)
  expect(dog.fills[2].filters).toEqual({ ...top.filters, exposure: 0, contrast: 0, saturation: 0 })
  expect(getAltText(dog).text).toBe('Dog playing')
  expect(cat.fills).toEqual(sibling)
  expect(dog.opacity).toBeCloseTo(0.7)
})

test('a drag has one step named for its last value, typed changes and Reset stand alone, neutral edits do nothing', async () => {
  const { editor, picture } = fixture()
  const target = pictureTarget(editor, ready)!
  expect(target.node).toBe(picture)
  expect(target.reason).toBeUndefined()
  expect(target.paint).toBe(pictureTarget(editor, ready)!.paint)
  const change = (value?: number, coalesceKey?: string) => adjustPicture(editor, pictureTarget(editor, ready)!,
    value === undefined ? ready : { ...ready, field: 'contrast', value, coalesceKey })
  change()
  change(0)
  expect(change(10, 'drag')?.label).toBe('Contrast 10')
  change(25, 'drag')
  change(25)
  expect(editor.undo.stacks.undo.map(step => step.label)).toEqual(['Contrast 25'])
  editor.undoAction()
  expect(picture.fills[1].filters?.contrast ?? 0).toBe(0)
  editor.redoAction()
  expect(picture.fills[1].filters?.contrast).toBe(0.25)
  change(-10)
  change()
  change()
  expect(editor.undo.stacks.undo.map(step => step.label)).toEqual(['Contrast 25', 'Contrast -10', 'Reset picture adjustments'])
  editor.undoAction()
  expect(picture.fills[1].filters?.contrast).toBe(-0.1)
  expect(editor.getSelectedNode()?.id).toBe(picture.id)
})

test('blocked, hidden, covered, masked, unreadable and stale paints reject a late edit', async () => {
  const { editor, graph, frame, picture, photo } = fixture()
  const target = pictureTarget(editor, ready)!
  expect(target.reason).toBeUndefined()
  expect(target.paint).toBe(picture.fills[1])
  const write = (canvasReady = true) => adjustPicture(editor, target, { canvasReady, field: 'exposure', value: 20 })
  write(false)
  editor.setReadOnly(true)
  write()
  editor.setReadOnly(false)
  graph.updateNode(frame.id, { locked: true })
  write()
  graph.updateNode(frame.id, { locked: false, visible: false })
  write()
  graph.updateNode(frame.id, { visible: true })
  graph.updateNode(picture.id, { isMask: true })
  write()
  graph.updateNode(picture.id, { isMask: false, fills: [photo, ink] })
  expect(pictureTarget(editor, ready)).toBeUndefined()
  graph.updateNode(picture.id, { fills: [gradient, { ...photo, opacity: 0.9 }] })
  write()
  graph.images.delete(photo.imageHash!)
  const missing = pictureTarget(editor, ready)!
  expect(missing.reason).toBe('Can’t read this picture. Choose Replace picture.')
  adjustPicture(editor, missing, { ...ready, field: 'exposure', value: 20 })
  expect(picture.fills[1]).toEqual({ ...photo, opacity: 0.9 })
  expect(editor.undo.stacks.undo).toHaveLength(0)
})

test('even the same picture id in a reopened graph cannot receive an old input', async () => {
  const { editor } = fixture()
  const file = await serializeDocument(editor)
  await openFigBytes(editor, file)
  const id = editor.graph.getAllNodes().find(node => node.name === 'Dog')!.id
  editor.select([id])
  const target = pictureTarget(editor, ready)!
  await openFigBytes(editor, file)
  editor.select([id])
  const next = pictureTarget(editor, ready)!
  expect(next.node.id).toBe(target.node.id)
  expect(next.node).not.toBe(target.node)
  const before = structuredClone(next.node.fills)
  adjustPicture(editor, target, { ...ready, field: 'contrast', value: 50 })
  expect(next.node.fills).toEqual(before)
  expect(editor.undo.stacks.undo).toHaveLength(0)
})
