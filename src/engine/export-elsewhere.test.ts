// Rule: a download looks the same in any other program as the design does here. An SVG needs no font and keeps its holes,
// a PDF page is the design's size on paper, no text is missing because its font was still loading, and the design is untouched.
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createEditor } from '@open-pencil/core'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { createCanvasKitRasterCodec, headlessRenderer } from '@open-pencil/core/io/formats/raster'
import { installTextInkMeasurer } from '@open-pencil/core/text'
import { regenerateFillGeometry } from '@open-pencil/core/vector'
import type { Fill, NodeType, SceneNode, VectorNetwork } from '@open-pencil/scene-graph'
import { expect, test, vi } from 'vitest'
import { exportDesign } from './export.ts'
import { keepFontsOnOurSite } from './fonts.ts'
import { useLocalFonts } from './node-fonts.ts'

useLocalFonts()

const blue = { type: 'SOLID', visible: true, opacity: 1, color: { r: 0, g: 0, b: 1, a: 1 } } as const
const red = { ...blue, color: { r: 1, g: 0, b: 0, a: 1 } }
const fade: Fill = { ...blue, type: 'GRADIENT_LINEAR', gradientStops: [{ position: 0, color: red.color }, { position: 1, color: blue.color }],
  gradientTransform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 } }
// The canvas moves a line of text to a whole pixel: here it is on one already.
const text = { name: 'Headline', text: 'Open', fontFamily: 'Inter', fontWeight: 700, fontSize: 60, x: 90, y: 100.4, width: 200, height: 80, fills: [blue] }

function design(width = 400, height = 300) {
  const editor = createEditor()
  const frame = editor.graph.createNode('FRAME', editor.state.currentPageId, { width, height, fills: [] })
  return { editor, add: (type: NodeType, changes: Partial<SceneNode>) => editor.graph.createNode(type, frame.id, changes) }
}
type Design = ReturnType<typeof design>

async function asSvg({ editor }: Design) {
  const { data, warnings } = await exportDesign(editor, { format: 'svg', scope: 'page' })
  return { svg: data as string, warnings }
}

async function asPng({ editor }: Design, scope: 'page' | 'selection' = 'page') {
  const { data } = await exportDesign(editor, { format: 'png', scope })
  return createCanvasKitRasterCodec(await getCanvasKit()).decode(data as Uint8Array)!
}

/** The part of a design's inked pixels, edges aside, that come out in another colour when the shapes in its SVG are drawn. */
async function strayInk(file: Design) {
  const kit = await getCanvasKit()
  const { width, height, data } = await asPng(file)
  const [, transform, shapes] = (await asSvg(file)).svg.match(/<g transform="([^"]+)">([^]*?)<\/g>/)!
  const surface = kit.MakeSurface(width, height)!
  const canvas = surface.getCanvas()
  canvas.clear(kit.WHITE)
  for (const [, name, values] of transform!.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const [a = 0, b = 0, c = 0] = values!.split(/[ ,]+/).map(Number)
    if (name === 'translate') canvas.translate(a, b)
    else if (name === 'rotate') canvas.rotate(a, b, c)
    else if (name === 'scale') canvas.scale(a, b)
    else throw new Error(`Unexpected ${name}`)
  }
  for (const [, d, rule = '', colour, opacity = 1] of shapes!.matchAll(/<path d="([^"]+)"([^>]*?) fill="(#\w+)"(?: fill-opacity="([^"]+)")?/g)) {
    const paint = new kit.Paint()
    paint.setAntiAlias(true)
    paint.setColor(kit.parseColorString(colour!))
    paint.setAlphaf(Number(opacity))
    const path = new kit.PathBuilder().addPath(kit.Path.MakeFromSVGString(d!)!)
    if (rule.includes('evenodd')) path.setFillType(kit.FillType.EvenOdd)
    canvas.drawPath(path.snapshot(), paint)
  }
  const drawn = canvas.readPixels(0, 0, { width, height, colorType: kit.ColorType.RGBA_8888, alphaType: kit.AlphaType.Unpremul, colorSpace: kit.ColorSpace.SRGB })!
  const channels = [0, 1, 2, 3]
  let [inked, stray] = [0, 0]
  for (let at = 0; at < data.length; at += 4) {
    if ([-4, 4, -4 * width, 4 * width].some(step => channels.some(c => data[at + c] !== data[at + step + c]))) continue
    const alpha = data[at + 3]! / 255
    if (alpha) inked++
    if (channels.slice(0, 3).some(c => Math.abs(data[at + c]! * alpha + 255 * (1 - alpha) - drawn[at + c]!) > 24)) stray++
  }
  surface.delete()
  expect(inked).toBeGreaterThan(300)
  return stray / inked
}

test('a font still loading when Download is pressed is waited for', async () => {
  const flyer = design()
  flyer.add('TEXT', { ...text, fontFamily: 'Lora' })
  expect((await asPng(flyer)).data.filter((alpha, at) => at % 4 === 3 && alpha === 255).length).toBeGreaterThan(1000)
})

test.each([
  { how: 'as typed', changes: {} },
  { how: 'turned', changes: { rotation: 30 } },
  { how: 'turned and flipped', changes: { rotation: 30, flipX: true } },
  { how: 'on two lines', changes: { text: 'Open\ndaily', height: 160, y: 40.4 } },
  { how: 'struck through', changes: { textDecoration: 'STRIKETHROUGH' } },
] satisfies { how: string, changes: Partial<SceneNode> }[])('text $how becomes one shape in an SVG, where the canvas draws it, and stays text in the design', async ({ changes }) => {
  const flyer = design()
  const headline = flyer.add('TEXT', { ...text, ...changes })
  const { svg, warnings } = await asSvg(flyer)
  expect(svg).not.toMatch(/<text|font-family/)
  expect(svg.match(/<path/g)).toHaveLength(1)
  expect(warnings).toEqual([])
  expect(await strayInk(flyer)).toBeLessThan(0.01)
  expect(headline).toMatchObject({ type: 'TEXT', text: 'Open', ...changes })
  expect(flyer.editor.undo.canUndo).toBe(false)
})

const [faint, faintRed, green] = [{ ...blue, opacity: 0.5 }, { ...red, opacity: 0.5 }, { ...blue, color: { r: 0, g: 0.6, b: 0, a: 1 } }]
test.each([
  { what: 'a line through see-through letters', changes: { fills: [faint], textDecoration: 'STRIKETHROUGH' } },
  { what: 'see-through letters that overlap', changes: { fills: [faint], letterSpacing: { value: -16, unit: 'PIXELS' } } },
  { what: 'a line through letters in two colours, the upper see-through', changes: { fills: [blue, faintRed], textDecoration: 'STRIKETHROUGH' } },
  { what: 'a word drawn after the line through the rest', changes: { fills: [blue, faintRed], textDecoration: 'STRIKETHROUGH', styleRuns: [{ start: 1, length: 2, style: { fills: [green] } }] } },
  { what: 'a line of its own see-through colour', changes: { textDecoration: 'STRIKETHROUGH', textDecorationFills: [{ ...red, color: { ...red.color, a: 0.5 } }] } },
] satisfies { what: string, changes: Partial<SceneNode> }[])('$what shows as often as the canvas paints it', async ({ changes }) => {
  const flyer = design()
  flyer.add('TEXT', { ...text, ...changes })
  expect(await strayInk(flyer)).toBeLessThan(0.01)
})

test('a letter that is two in capitals is two in an SVG, and the words after it keep their colours', async () => {
  const [shown, typed] = await Promise.all([['Straße 5', 7], ['STRASSE 5', 8]].map(async ([words, start]) => {
    const flyer = design()
    flyer.add('TEXT', { ...text, text: words as string, textCase: 'UPPER', width: 370, styleRuns: [{ start: start as number, length: 1, style: { fills: [red] } }] })
    return (await asSvg(flyer)).svg
  }))
  expect(shown).toContain('#FF0000')
  expect(shown).toBe(typed)
})

test('words keep their own colours, as see-through as the canvas draws them', async () => {
  const flyer = design()
  flyer.add('TEXT', { ...text, styleRuns: [{ start: 1, length: 2, style: { fills: [{ ...red, color: { ...red.color, a: 0.5 } }] } }] })
  const paints = [...(await asSvg(flyer)).svg.matchAll(/<path[^>]*?(?: fill="(#\w+)")(?: fill-opacity="(\S+)")?/g)].map(([, colour, opacity]) => [colour, opacity])
  expect(paints).toEqual([['#0000FF', undefined], ['#FF0000', '0.5'], ['#0000FF', undefined]])
})

test('on a gradient, a word of its own colour is only as see-through as its paint, as on the canvas', async () => {
  const flyer = design()
  flyer.add('TEXT', { ...text, fills: [fade], styleRuns: [{ start: 1, length: 2, style: { fills: [{ ...red, color: { ...red.color, a: 0.5 } }] } }] })
  const { data } = await asPng(flyer)
  expect(data.filter((alpha, at) => at % 4 === 3 && alpha === 255 && data[at - 3] === 255 && !data[at - 1]).length).toBeGreaterThan(500)
  expect((await asSvg(flyer)).svg).toMatch(/fill="#FF0000"(?! fill-opacity)/)
})

test.each([
  { what: 'a shape', type: 'VECTOR', changes: { width: 100, height: 60 } },
  { what: 'a text', type: 'TEXT', changes: text },
] satisfies { what: string, type: NodeType, changes: Partial<SceneNode> }[])('$what that masks by its outline hides nothing inside it, however see-through it is', async ({ type, changes }) => {
  const flyer = design()
  flyer.add(type, { ...type === 'VECTOR' && { vectorNetwork: twoSquares }, ...changes, isMask: true, maskType: 'VECTOR', fills: [{ ...blue, opacity: 0.25 }] })
  flyer.add('RECTANGLE', { width: 400, height: 300, fills: [red] })
  expect((await asPng(flyer)).data.filter((alpha, at) => at % 4 === 3 && alpha === 255).length).toBeGreaterThan(1000)
  const mask = (await asSvg(flyer)).svg.match(/<mask [^]*?<\/mask>/)![0]
  expect(mask).toMatch(/<path/)
  expect(mask).not.toMatch(/opacity/)
})

const otf = '/System/Library/Fonts/Supplemental/STIXGeneral.otf'
test.skipIf(!existsSync(otf))('a line through letters cuts no holes in them, whichever way round their font draws them', async () => {
  keepFontsOnOurSite(async () => new Uint8Array(await readFile(otf)).buffer)
  const flyer = design()
  flyer.add('TEXT', { ...text, y: 100.1, fontFamily: 'Bebas Neue', fontWeight: 400, textDecoration: 'STRIKETHROUGH' })
  expect(await strayInk(flyer)).toBeLessThan(0.01)
  useLocalFonts()
})

test.each([
  { what: 'one line of text', changes: {} },
  { what: 'turned text', changes: { rotation: 30 } },
  { what: 'lines that run past their box', changes: { text: 'Open\ndaily', height: 60, textAutoResize: 'NONE' } },
] satisfies { what: string, changes: Partial<SceneNode> }[])('the picture of $what is the size of its PNG', async ({ changes }) => {
  const renderer = await headlessRenderer()
  const uninstall = installTextInkMeasurer(node => renderer.measureTextInk(node)) // as the editor's canvas does
  const flyer = design()
  flyer.editor.select([flyer.add('TEXT', { ...text, ...changes }).id])
  const png = await asPng(flyer, 'selection')
  const { data } = await exportDesign(flyer.editor, { format: 'svg', scope: 'selection' })
  uninstall()
  const [width = 0, height = 0] = (data as string).match(/ width="(\S+)" height="(\S+)" viewBox="\S+ \S+ \1 \2"/)!.slice(1).map(Number)
  expect(Math.abs(width - png.width)).toBeLessThan(2)
  expect(Math.abs(height - png.height)).toBeLessThan(2)
})

const straight = { x: 0, y: 0 }
const loop = (first: number) => [0, 1, 2, 3].map(at => ({ start: first + at, end: first + (at + 1) % 4, tangentStart: straight, tangentEnd: straight }))
const box = (left: number, top: number, side: number) => [{ x: left, y: top }, { x: left + side, y: top }, { x: left + side, y: top + side }, { x: left, y: top + side }]
const twoSquares: VectorNetwork = { vertices: [...box(0, 0, 40), ...box(60, 20, 40)], segments: [...loop(0), ...loop(4)],
  regions: [[0, 1, 2, 3], [4, 5, 6, 7]].map(sides => ({ windingRule: 'NONZERO', loops: [sides] })) }

const outlines = (network: VectorNetwork) => regenerateFillGeometry(network, [{ windingRule: 'NONZERO', commandsBlob: new Uint8Array() }])
const asOne: VectorNetwork = { ...twoSquares, regions: [{ windingRule: 'NONZERO', loops: twoSquares.regions.flatMap(({ loops }) => loops) }] }
test.each([
  { what: 'a text', type: 'TEXT', changes: text, paths: 1 },
  { what: 'a text with a word of another colour', type: 'TEXT', changes: { ...text, styleRuns: [{ start: 1, length: 2, style: { fills: [red] } }] }, paths: 1 },
  { what: 'a star', type: 'STAR', changes: { width: 200, height: 200, pointCount: 5 }, paths: 1 },
  { what: 'two shapes in one', type: 'VECTOR', changes: { width: 100, height: 60, vectorNetwork: twoSquares }, paths: 2 },
  { what: 'two shapes saved without their points', type: 'VECTOR', changes: { width: 100, height: 60, fillGeometry: outlines(twoSquares) }, paths: 2 },
  { what: 'two shapes saved apart but drawn as one', type: 'VECTOR', changes: { width: 100, height: 60, vectorNetwork: asOne, fillGeometry: outlines(twoSquares) }, paths: 2 },
  { what: 'two shapes, each with a paint, saved as one', type: 'VECTOR', changes: { width: 100, height: 60, fillGeometry: outlines(asOne),
    vectorNetwork: { ...twoSquares, regions: twoSquares.regions.map(region => ({ ...region, fills: [fade] })) } }, paths: 2 },
] satisfies { what: string, type: NodeType, changes: Partial<SceneNode>, paths: number }[])('a gradient runs once over the whole of $what', async ({ type, changes, paths }) => {
  const flyer = design()
  flyer.add(type, { ...changes, fills: [fade] })
  const { svg } = await asSvg(flyer)
  const kit = await getCanvasKit()
  // An SVG gives a gradient’s ends as parts of the width of the path it fills.
  const ends = [...svg.matchAll(/ (?:d|points)="([^"]+)"[^>]* fill="url\(#(\w+)\)"/g)].map(([, points, id]) => {
    const [scale = 1, , , , moved = 0] = svg.match(new RegExp(`id="${id}"[^>]*gradientTransform="matrix\\(([^)]+)`))?.[1]!.split(' ').map(Number) ?? []
    const [left = 0, , right = 0] = kit.Path.MakeFromSVGString(points!.startsWith('M') ? points! : `M${points}Z`)!.computeTightBounds()
    return [left + moved * (right - left), left + (moved + scale) * (right - left)].map(end => Math.round(end) + 0)
  })
  expect(ends).toEqual(Array(paths).fill([0, changes.width]))
})

test('a cropped picture in a text shows the same part of it', async () => {
  const crop: Fill = { ...blue, type: 'IMAGE', imageHash: 'photo', imageScaleMode: 'CROP', imageTransform: { m00: 0.5, m01: 0, m02: 0.25, m10: 0, m11: 0.5, m12: 0.25 } }
  const photo = design(40, 40)
  photo.add('RECTANGLE', { width: 40, height: 40, fills: [red] })
  const { data } = await exportDesign(photo.editor, { format: 'png', scope: 'page' })
  const [placed, wanted] = await Promise.all((['TEXT', 'RECTANGLE'] as const).map(async type => {
    const flyer = design()
    flyer.editor.graph.images.set('photo', data as Uint8Array)
    flyer.add(type, { ...text, fills: [crop] })
    return (await asSvg(flyer)).svg.match(/<image [^>]*transform="matrix\(([^)]+)/)![1]!.split(' ').map(Number)
  }))
  placed!.forEach((value, at) => expect(value).toBeCloseTo(wanted![at]!, 3))
})

test.each([
  { what: 'An emoji', changes: { text: 'Yay 🎉' } },
  { what: 'Arabic', changes: { text: 'مرحبا' } },
])('$what stays text in an SVG, and its layer is named', async ({ changes }) => {
  const flyer = design()
  flyer.add('TEXT', { ...text, ...changes })
  const { svg, warnings } = await asSvg(flyer)
  expect(svg).toContain(changes.text)
  expect(warnings).toEqual([expect.stringMatching(/“Headline” stays as text.*PNG or PDF/)])
})

test('a dotted line under letters becomes a plain one, and the download says so', async () => {
  const flyer = design()
  flyer.add('TEXT', { ...text, textDecoration: 'UNDERLINE', textDecorationStyle: 'DOTTED' })
  const { svg, warnings } = await asSvg(flyer)
  expect(svg).not.toContain('<text')
  expect(warnings).toEqual([expect.stringMatching(/dotted or wavy line under “Headline”.*PNG or PDF/)])
})

test('another design opened while the fonts load is neither downloaded in place of this one nor laid out by it', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const flyer = design()
  flyer.add('TEXT', { ...text, fontFamily: 'Caveat' })
  const next = design()
  // As a file can hold it: narrower than its words, until something in the design changes.
  const words = next.add('TEXT', { ...text, width: 5, textAutoResize: 'WIDTH_AND_HEIGHT' })
  const download = exportDesign(flyer.editor, { format: 'png', scope: 'page' })
  flyer.editor.replaceGraph(next.editor.graph)
  await expect(download).rejects.toThrow('Couldn’t export')
  expect(words.width).toBe(5)
  vi.restoreAllMocks()
})

test('a line of its own colour stays over a word of its own colour, though the rest of the text has that colour too', async () => {
  const flyer = design()
  flyer.add('TEXT', { ...text, textDecoration: 'STRIKETHROUGH', textDecorationFills: [blue], styleRuns: [{ start: 1, length: 2, style: { fills: [fade] } }] })
  const paints = [...(await asSvg(flyer)).svg.matchAll(/<path[^>]*? fill="([^"]+)"/g)].map(([, paint]) => paint!)
  expect(paints.findLastIndex(paint => paint.startsWith('url'))).toBeGreaterThan(-1)
  expect(paints.at(-1)).toBe('#0000FF')
})

test('shapes that overlap in one drawing take each of its paints in turn', async () => {
  const logo = design()
  const vectorNetwork: VectorNetwork = {
    vertices: [...box(0, 0, 60), ...box(30, 30, 60)], segments: [...loop(0), ...loop(4)],
    regions: [[0, 1, 2, 3], [4, 5, 6, 7]].map(sides => ({ windingRule: 'NONZERO' as const, loops: [sides] })),
  }
  const shape = logo.add('VECTOR', { x: 50, y: 50, width: 90, height: 90, fills: [blue, faintRed], vectorNetwork })
  expect(await strayInk(logo)).toBeLessThan(0.01)
  expect((await asSvg(logo)).warnings).toEqual([])
  logo.editor.graph.updateNode(shape.id, { strokes: [{ ...faintRed, weight: 4, align: 'CENTER' }] })
  expect((await asSvg(logo)).warnings).toEqual([expect.stringContaining('see-through line')])
})

test('an underlined text cut from a shape is cut by its letters alone, as on the canvas', async () => {
  const badge = design()
  const { graph } = badge.editor
  const cut = badge.add('BOOLEAN_OPERATION', { x: 50, y: 60, width: 300, height: 160, booleanOperation: 'SUBTRACT', fills: [blue] })
  graph.createNode('RECTANGLE', cut.id, { width: 300, height: 160, fills: [blue] })
  graph.createNode('TEXT', cut.id, { ...text, x: 40, y: 40.4, textDecoration: 'UNDERLINE' })
  expect(await strayInk(badge)).toBeLessThan(0.01)
})

test.each([
  { ring: 'a ring', line: false, saved: false },
  { ring: 'a ring with a loose line', line: true, saved: false },
  { ring: 'a ring with a loose line and a saved outline', line: true, saved: true },
  { ring: 'a ring saved as one outline for two shapes, with a loose line', line: true, saved: true, shapes: 2 },
])('$ring keeps its hole and its line', async ({ line, saved, shapes }) => {
  const logo = design()
  const vectorNetwork: VectorNetwork = {
    vertices: [...box(0, 0, 100), ...box(30, 30, 40), ...line ? [{ x: 0, y: 110 }, { x: 100, y: 110 }] : []],
    segments: [...loop(0), ...loop(4), ...line ? [{ start: 8, end: 9, tangentStart: straight, tangentEnd: straight }] : []],
    regions: [{ windingRule: 'EVENODD', loops: [[0, 1, 2, 3], [4, 5, 6, 7]] }],
  }
  const apart = vectorNetwork.regions[0]!.loops.map(sides => ({ windingRule: 'NONZERO' as const, loops: [sides] }))
  logo.add('VECTOR', { x: 50, y: 50, width: 100, height: 110, fills: [blue], strokes: [{ ...red, weight: 2, align: 'CENTER' }],
    vectorNetwork: shapes === 2 ? { ...vectorNetwork, regions: apart } : vectorNetwork,
    fillGeometry: saved ? regenerateFillGeometry(vectorNetwork, [{ windingRule: 'EVENODD', commandsBlob: new Uint8Array() }]) : [] })
  const { svg } = await asSvg(logo)
  expect(svg).toMatch(/<path d="[^"]*Z[^"]*Z"[^>]*fill-rule="evenodd"[^>]*fill="#0000FF"/)
  expect(svg.includes('M0 110L100 110')).toBe(line)
})

test('a PDF page is the design’s size on paper, every time', async () => {
  const flyer = design(816, 1056)
  flyer.add('RECTANGLE', { width: 816, height: 1056, fills: [blue] })
  for (let time = 0; time < 2; time++) {
    const { data } = await exportDesign(flyer.editor, { format: 'pdf', scope: 'page' })
    const pdf = Buffer.from(data as Uint8Array).toString('latin1')
    expect(pdf.match(/\/MediaBox\s*\[([^\]]+)\]/)?.[1]?.trim().split(/\s+/).map(Number)).toEqual([0, 0, 8.5 * 72, 11 * 72])
    expect(pdf).toContain('hubnx Design')
  }
})
