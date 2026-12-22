// Rule: a download looks the same in any other program as the design does here. An SVG needs no font and keeps its holes,
// a PDF page is the design's size on paper, no text is missing because its font was still loading, and the design is untouched.
import { createEditor } from '@open-pencil/core'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { createCanvasKitRasterCodec } from '@open-pencil/core/io/formats/raster'
import type { SceneNode } from '@open-pencil/scene-graph'
import { expect, test } from 'vitest'
import { exportDesign } from './export.ts'
import { useLocalFonts } from './node-fonts.ts'

useLocalFonts()

const blue = { type: 'SOLID', visible: true, opacity: 1, color: { r: 0, g: 0, b: 1, a: 1 } } as const
const red = { ...blue, color: { r: 1, g: 0, b: 0, a: 1 } }
const text = { name: 'Headline', text: 'Open', fontFamily: 'Inter', fontWeight: 700, fontSize: 60, x: 90, y: 100, width: 200, height: 80, fills: [blue] }

function design(width = 400, height = 300) {
  const editor = createEditor()
  const frame = editor.graph.createNode('FRAME', editor.state.currentPageId, { width, height, fills: [] })
  return { editor, add: (type: 'TEXT' | 'VECTOR' | 'RECTANGLE', changes: Partial<SceneNode>) => editor.graph.createNode(type, frame.id, changes) }
}
type Design = ReturnType<typeof design>

async function asSvg({ editor }: Design) {
  const { data, warnings } = await exportDesign(editor, { format: 'svg', scope: 'page' })
  return { svg: data as string, warnings }
}

/** Where a PNG has ink. */
async function inkInPng({ editor }: Design) {
  const { data } = await exportDesign(editor, { format: 'png', scope: 'page' })
  const image = createCanvasKitRasterCodec(await getCanvasKit()).decode(data as Uint8Array)!
  const [xs, ys]: [number[], number[]] = [[], []]
  image.data.forEach((alpha, at) => { if (at % 4 === 3 && alpha > 127) { const pixel = (at - 3) / 4; xs.push(pixel % image.width); ys.push(Math.floor(pixel / image.width)) } })
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs) + 1, Math.max(...ys) + 1]
}

/** Where an SVG's one path has ink, by its numbers alone. */
async function inkInSvg(svg: string) {
  const kit = await getCanvasKit()
  const [, transform, d] = svg.match(/<g transform="([^"]+)">\s*<path d="([^"]+)"/)!
  const path = new kit.PathBuilder().addPath(kit.Path.MakeFromSVGString(d!)!)
  for (const [, name, values] of [...transform!.matchAll(/(\w+)\(([^)]*)\)/g)].reverse()) {
    const [a = 0, b = 0, c = 0] = values!.split(/[ ,]+/).map(Number)
    if (name === 'translate') path.transform(kit.Matrix.translated(a, b))
    else if (name === 'rotate') path.transform(kit.Matrix.rotated(a * Math.PI / 180, b, c))
    else if (name === 'scale') path.transform(kit.Matrix.scaled(a, b))
    else throw new Error(`Unexpected ${name}`)
  }
  return [...path.snapshot().computeTightBounds()]
}

test('a font still loading when Download is pressed is waited for', async () => {
  const flyer = design()
  flyer.add('TEXT', { ...text, fontFamily: 'Lora' })
  const [left, top, right, bottom] = await inkInPng(flyer)
  expect(right! - left!).toBeGreaterThan(100)
  expect(bottom! - top!).toBeGreaterThan(30)
})

test.each([
  { how: 'as typed', changes: {} },
  { how: 'turned', changes: { rotation: 30 } },
  { how: 'turned and flipped', changes: { rotation: 30, flipX: true } },
  { how: 'on two lines', changes: { text: 'Open\ndaily', height: 160, y: 40 } },
])('text $how becomes one shape in an SVG, where the canvas draws it, and stays text in the design', async ({ changes }) => {
  const flyer = design()
  const headline = flyer.add('TEXT', { ...text, ...changes })
  const { svg, warnings } = await asSvg(flyer)
  expect(svg).not.toMatch(/<text|font-family/)
  expect(svg.match(/<path/g)).toHaveLength(1)
  expect(warnings).toEqual([])
  const [drawn, ink] = [await inkInSvg(svg), await inkInPng(flyer)]
  ink.forEach((edge, side) => expect(Math.abs(drawn[side]! - edge)).toBeLessThan(1.5))
  expect(headline).toMatchObject({ type: 'TEXT', text: changes.text ?? 'Open' })
  expect(flyer.editor.undo.canUndo).toBe(false)
})

test('a gradient runs over the whole text, and words of another colour keep it', async () => {
  const flyer = design()
  flyer.add('TEXT', { ...text, fills: [{ ...blue, type: 'GRADIENT_LINEAR',
    gradientStops: [{ position: 0, color: red.color }, { position: 1, color: blue.color }],
    gradientTransform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 } }] })
  expect((await asSvg(flyer)).svg.match(/<path[^>]*fill="url\(#/g)).toHaveLength(1)

  const twoColours = design()
  twoColours.add('TEXT', { ...text, styleRuns: [{ start: 0, length: 2, style: { fills: [red] } }] })
  const fills = [...(await asSvg(twoColours)).svg.matchAll(/<path[^>]*fill="(#\w+)"/g)].map(match => match[1])
  expect(fills).toEqual(['#FF0000', '#FF0000', '#0000FF', '#0000FF'])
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

const straight = { x: 0, y: 0 }
const loop = (first: number) => [0, 1, 2, 3].map(at => ({ start: first + at, end: first + (at + 1) % 4, tangentStart: straight, tangentEnd: straight }))
const square = (from: number, to: number) => [{ x: from, y: from }, { x: to, y: from }, { x: to, y: to }, { x: from, y: to }]
test.each([
  { ring: 'a ring', line: false },
  { ring: 'a ring with a loose line', line: true },
])('$ring keeps its hole', async ({ line }) => {
  const logo = design()
  logo.add('VECTOR', { x: 50, y: 50, width: 100, height: 110, fills: [blue], strokes: [{ ...red, weight: 2, align: 'CENTER' }], vectorNetwork: {
    vertices: [...square(0, 100), ...square(30, 70), ...line ? [{ x: 0, y: 110 }, { x: 100, y: 110 }] : []],
    segments: [...loop(0), ...loop(4), ...line ? [{ start: 8, end: 9, tangentStart: straight, tangentEnd: straight }] : []],
    regions: [{ windingRule: 'EVENODD', loops: [[0, 1, 2, 3], [4, 5, 6, 7]] }],
  } })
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
