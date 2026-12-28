import { flattenNodesToVectorProps } from '@open-pencil/core/canvas'
import type { getCanvasKit } from '@open-pencil/core/canvaskit'
import { exportBounds, withHeadlessExport } from '@open-pencil/core/io/formats/raster'
import { geometryBlobToSVGPath } from '@open-pencil/core/io/formats/svg'
import { shownSourceIndices, shownText, withTextInkMeasurer } from '@open-pencil/core/text'
import { regenerateFillGeometry } from '@open-pencil/core/vector'
import type { Fill, GeometryPath, SceneGraph, SceneNode, VectorNetwork, VectorRegion } from '@open-pencil/scene-graph'
import { GeometryCommand } from '@open-pencil/scene-graph/geometry'
import { gradientTransformInBox } from '@open-pencil/scene-graph/gradient'
import { asMaskShape } from '@open-pencil/scene-graph/masks'
import { paintShows } from '@open-pencil/scene-graph/paints'
import { hasRegionFills, looseSegments, regionSVGPaths, vectorNetworkToSVGPaths } from '@open-pencil/scene-graph/vector-network'

type Renderer = Parameters<typeof flattenNodesToVectorProps>[0]
type CanvasKit = Awaited<ReturnType<typeof getCanvasKit>>
type Box = Pick<SceneNode, 'x' | 'y' | 'width' | 'height'>

const inItsOwnAxes = { x: 0, y: 0, rotation: 0, flipX: false, flipY: false }
const boxOf = ({ width, height }: SceneNode): Box => ({ x: 0, y: 0, width, height })

/** Paints laid over the box `from`, written for the box `to`, so that they stay where they are. */
function refit(fills: Fill[], from: Box, to: Box) {
  if (![from.width, from.height, to.width, to.height].every(side => side > 0)) return fills
  const box = { x: (to.x - from.x) / from.width, y: (to.y - from.y) / from.height, width: to.width / from.width, height: to.height / from.height }
  return fills.map(({ gradientTransform, imageTransform, ...fill }) => ({
    ...fill,
    ...gradientTransform && { gradientTransform: gradientTransformInBox(gradientTransform, box) },
    ...imageTransform && { imageTransform: gradientTransformInBox(imageTransform, box) },
  }))
}

/** The canvas lays these over the whole layer, an SVG over each path. */
const isLaidOverPaths = ({ type }: Fill) => ['GRADIENT_LINEAR', 'GRADIENT_RADIAL', 'GRADIENT_DIAMOND'].includes(type)

function fillsForPath(kit: CanvasKit, layer: SceneNode, fills: Fill[], d: string, { x, y } = { x: 0, y: 0 }) {
  const path = fills.some(isLaidOverPaths) ? kit.Path.MakeFromSVGString(d) : null
  if (!path) return fills
  const [left = 0, top = 0, right = 0, bottom = 0] = path.computeTightBounds()
  path.delete()
  const drawn = { x: x + left, y: y + top, width: right - left, height: bottom - top }
  return fills.flatMap(fill => isLaidOverPaths(fill) ? refit([fill], boxOf(layer), drawn) : fill)
}

const shown = (paints: Fill[]) => paints.filter(({ visible }) => visible)
const isOneColour = (paints: Fill[]) => paints.length === 1 && paints[0]!.type === 'SOLID' && (paints[0]!.blendMode ?? 'NORMAL') === 'NORMAL'
const same = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other)

/** Whether the canvas draws the words and lines that have paints of their own after the rest, by themselves: not where one colour draws each. */
function drawsOwnPaintsApart({ fills, styleRuns, textDecorationFills }: SceneNode) {
  const lines = [textDecorationFills, ...styleRuns.map(({ style }) => style.textDecorationFills ?? [])].filter(paints => paints.length)
  const own = [...lines, ...styleRuns.flatMap(({ style }) => style.fills ? [style.fills] : [])].map(shown)
  const rest = shown(fills)
  return own.length > 0 && !(own.every(isOneColour) && rest.length === 1 && rest[0]!.type === 'SOLID')
}

/** The text as the canvas shows it: "ß" in capitals is two letters, and a word's own colour is as see-through as it and its paint are, or, drawn apart, as its paint alone. A word's or a line's own paint is marked, since it can be the same as the rest's. */
function asShown(text: SceneNode): SceneNode {
  const sources = shownSourceIndices(text)
  const at = (index: number) => sources.filter(source => source < index).length
  const typed = (textCase?: SceneNode['textCase']) => textCase?.startsWith('SMALL_CAPS') ? textCase : 'ORIGINAL' as const
  const apart = drawsOwnPaintsApart(text)
  const own = (paints: Fill[]) => paints.map(fill => ({ ...fill, ...!apart && { opacity: fill.opacity * fill.color.a }, isOwn: true }))
  return {
    ...text, ...inItsOwnAxes, text: shownText(text), textCase: typed(text.textCase), textDecorationFills: own(text.textDecorationFills),
    styleRuns: text.styleRuns.map(({ start, length, style }) => ({
      start: at(start), length: at(start + length) - at(start),
      style: { ...style, textCase: typed(style.textCase ?? text.textCase), ...style.fills && { fills: own(style.fills) },
        ...style.textDecorationFills && { textDecorationFills: own(style.textDecorationFills) } },
    })),
  }
}

/** Each way the text's characters are lined, the text's own first. */
const linedAs = (text: SceneNode) => [text, ...text.styleRuns.map(({ style }) => ({
  textDecoration: style.textDecoration ?? text.textDecoration, textDecorationStyle: style.textDecorationStyle ?? text.textDecorationStyle,
}))]
const withoutLines = (text: SceneNode): SceneNode => ({
  ...text, textDecoration: 'NONE', styleRuns: text.styleRuns.map(run => ({ ...run, style: { ...run.style, textDecoration: 'NONE' } })),
})

/** The corners of a region's sides and the points that bend them, which it stays within. */
function pointsOf({ vertices, segments }: VectorNetwork, loops: number[][]) {
  return loops.flat().map(index => segments[index]!).map(({ start, end, tangentStart, tangentEnd }) => {
    const [a, b] = [vertices[start]!, vertices[end]!]
    return [a, { x: a.x + tangentStart.x, y: a.y + tangentStart.y }, { x: b.x + tangentEnd.x, y: b.y + tangentEnd.y }, b]
  })
}

/** A letter or line, running clockwise: an .otf font draws its letters the other way round from a line through them, and the two would cut holes in each other. */
function pieceOf(network: VectorNetwork, loops: number[][]) {
  const sides = pointsOf(network, loops)
  let area = 0
  for (const points of sides) for (let at = 1; at < 4; at++) area += points[at - 1]!.x * points[at]!.y - points[at]!.x * points[at - 1]!.y
  const [across, down] = (['x', 'y'] as const).map(axis => sides.flat().map(point => point[axis]))
  const [left, right, top, bottom] = [Math.min(...across!), Math.max(...across!), Math.min(...down!), Math.max(...down!)]
  return { loops: area < 0 ? loops.map(loop => loop.toReversed()) : loops, left, right, top, bottom }
}
type Piece = ReturnType<typeof pieceOf>
const meet = (one: Piece, other: Piece) => one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom

/** Each piece with one paint, in the canvas's order: all of them in every paint of the text, or first the plain ones and then the words and the lines that have their own. */
function inPaintOrder(text: SceneNode, layer: Fill[], pieces: { piece: Piece, own?: Fill[] }[], letters: number) {
  if (!drawsOwnPaintsApart(text)) return layer.flatMap(fill => pieces.map(({ piece, own }) => ({ piece, fill: own?.[0] ?? fill })))
  const plain = pieces.filter(({ own }) => !own)
  const [words, lines] = [pieces.slice(0, letters), pieces.slice(letters)]
  const most = Math.max(0, ...words.map(({ own }) => own?.length ?? 0))
  return [
    ...layer.flatMap(fill => plain.map(({ piece }) => ({ piece, fill }))),
    ...Array.from({ length: most }, (_, turn) => words.flatMap(({ piece, own }) => own?.[turn] ? { piece, fill: own[turn] } : [])).flat(),
    ...lines.flatMap(({ piece, own = [] }) => own.map(fill => ({ piece, fill }))),
  ]
}

/** Whether a paint laid on itself shows no more than once. A picture may be see-through. */
const isOpaque = ({ type, opacity, blendMode = 'NORMAL', gradientStops }: Fill) => opacity === 1 && blendMode === 'NORMAL'
  && (type === 'SOLID' || Boolean(gradientStops?.every(({ color }) => color.a === 1)))

/** Pieces of one paint in a row as one shape, but for see-through ones that may meet: the canvas paints there twice. */
function inFewShapes(painted: { piece: Piece, fill: Fill }[]) {
  const shapes: { fill: Fill, pieces: Piece[] }[] = []
  for (const { piece, fill } of painted) {
    const row = shapes.slice(shapes.findLastIndex(shape => !same(shape.fill, fill)) + 1)
    const shape = row.find(({ pieces }) => isOpaque(fill) || !pieces.some(other => meet(piece, other)))
    if (shape) shape.pieces.push(piece)
    else shapes.push({ fill, pieces: [piece] })
  }
  return shapes
}

/** A text's letters as shapes in its own box, so its turn, shadow and outline stay as they are. */
function lettersAsShapes(renderer: Renderer, graph: SceneGraph, text: SceneNode): Partial<SceneNode> | null {
  if (text.textPathData) return null
  const layer = asShown(text)
  const flat = flattenNodesToVectorProps(renderer, graph, [layer])
  if (!flat?.vectorNetwork) return null
  const { x, y, vectorNetwork } = flat
  const network = { ...vectorNetwork, vertices: vectorNetwork.vertices.map(point => ({ ...point, x: point.x + x, y: point.y + y })) }
  const pieces = network.regions.map(({ loops, fills }) => ({ piece: pieceOf(network, loops), own: fills?.every(fill => 'isOwn' in fill) ? shown(fills) : undefined }))
  // The lines under and through the letters come after them.
  const letters = linedAs(text).some(({ textDecoration }) => textDecoration !== 'NONE')
    ? flattenNodesToVectorProps(renderer, graph, [withoutLines(layer)])?.vectorNetwork?.regions.length ?? 0 : pieces.length
  const shapes = inFewShapes(inPaintOrder(layer, shown(flat.fills), pieces, letters))
  // Letters without a paint keep their sides together, or each side would be a line of its own.
  const regions = shapes.length ? shapes : [{ pieces: pieces.map(({ piece }) => piece), fill: null }]
  return { type: 'VECTOR', fillGeometry: [], vectorNetwork: { ...network, regions: regions.map(({ pieces, fill }): VectorRegion => ({
    windingRule: 'NONZERO', loops: pieces.flatMap(({ loops }) => loops), fills: fill ? refit([fill], flat, boxOf(text)) : [],
  })) } }
}

/** The lines of a drawing that enclose nothing, as one more outline of it. */
function looseOutline(network: VectorNetwork): GeometryPath[] {
  const segments = looseSegments(network)
  if (!segments.length) return []
  const codes = { M: GeometryCommand.MOVE, L: GeometryCommand.LINE, Q: GeometryCommand.QUAD, C: GeometryCommand.CUBIC, Z: GeometryCommand.CLOSE }
  const commands = vectorNetworkToSVGPaths({ ...network, segments, regions: [] }, null).join('').matchAll(/([MLQCZ])([^MLQCZ]*)/g)
  const bytes = [...commands].flatMap(([, code, points]) => [codes[code as keyof typeof codes],
    ...new Uint8Array(new Float32Array((points!.match(/-?(?:\d*\.)?\d+(?:e[-+]?\d+)?/g) ?? []).map(Number)).buffer)])
  return [{ windingRule: 'NONZERO', commandsBlob: new Uint8Array(bytes) }]
}

/** Whether a drawing's paints are laid one after the other, each over all of its shapes, rather than all of them shape by shape. */
const isPaintedInTurns = ({ type, fills, vectorNetwork }: SceneNode) => type === 'VECTOR' && shown(fills).length > 1 && !hasRegionFills(vectorNetwork)

/** Each region with its own paints and outline: the engine leaves out other shapes' fill rule, which fills their holes. */
function regionsApart(kit: CanvasKit, vector: SceneNode): Partial<SceneNode> | null {
  const { fills, fillGeometry, strokes, strokeGeometry } = vector
  const network = vector.vectorNetwork ?? { vertices: [], segments: [], regions: [] }
  const { regions } = network
  if (!regions.length && !fillGeometry.length) return null
  const saved = fillGeometry.length ? fillGeometry : regenerateFillGeometry(network, [{ windingRule: 'NONZERO', commandsBlob: new Uint8Array() }])
  const matches = saved.length === regions.length
  // A file can hold another number of outlines than regions. The canvas draws them, unless the regions have paints of their own.
  const traced = !matches && hasRegionFills(network)
  // Those outlines leave out the lines that enclose nothing.
  const loose = !traced && regions.length && strokes.length && !strokeGeometry.length ? looseOutline(network) : []
  const turns = isPaintedInTurns(vector) ? shown(fills).map(fill => [fill]) : [fills]
  if (!traced && !matches && !loose.length && turns.length < 2 && !fills.some(isLaidOverPaths)) return null
  const outlines: VectorRegion[] = traced || matches ? regions : saved.map(({ windingRule }) => ({ windingRule, loops: [] }))
  const paths = traced ? regionSVGPaths(network) : saved.map(({ commandsBlob }) => geometryBlobToSVGPath(commandsBlob))
  return {
    fillGeometry: traced ? [] : [...turns.flatMap(() => saved), ...loose],
    vectorNetwork: { ...network, regions: [
      ...turns.flatMap(turn => outlines.map((region, at) => ({ ...region, fills: fillsForPath(kit, vector, region.fills ?? turn, paths[at]!) }))),
      ...loose.map(({ windingRule }) => ({ windingRule, loops: [], fills: [] })),
    ] },
  }
}

/** Shapes that can be smaller than their layer. */
const SHAPES = ['POLYGON', 'STAR', 'ELLIPSE', 'BOOLEAN_OPERATION']

function asDrawn(renderer: Renderer, kit: CanvasKit, graph: SceneGraph, layer: SceneNode): Partial<SceneNode> | null {
  if (layer.type === 'VECTOR') return regionsApart(kit, layer)
  if (!SHAPES.includes(layer.type) || !layer.fills.some(isLaidOverPaths)) return null
  const flat = flattenNodesToVectorProps(renderer, graph, [{ ...layer, ...inItsOwnAxes }])
  return flat?.vectorNetwork ? { fills: fillsForPath(kit, layer, layer.fills, regionSVGPaths(flat.vectorNetwork).join(''), flat) } : null
}

/** The part of the shapes' picture that a PNG of the same layers shows: a shape is measured by its box, but text by its letters. */
function viewBoxOf(letters: ReturnType<typeof exportBounds>, shapes: ReturnType<typeof exportBounds>) {
  if (!letters || !shapes) return null
  // Half a pixel more, since the canvas moves letters to whole ones.
  const [left, top] = [Math.max(letters.minX - 0.5, shapes.minX), Math.max(letters.minY - 0.5, shapes.minY)]
  const [right, bottom] = [Math.min(letters.maxX + 0.5, shapes.maxX), Math.min(letters.maxY + 0.5, shapes.maxY)]
  return [left - shapes.minX, top - shapes.minY, right - left, bottom - top].map(value => Math.round(value * 100) / 100)
}

/**
 * Makes an export's own copy of a design draw the same in every program: its text becomes shapes, since an SVG holds no
 * fonts, holes stay holes, and gradients stay where they are. Answers with the picture's view box, and says what still
 * differs: text the engine can't outline (emoji, Arabic, Hindi, text on a path) and dotted or wavy lines.
 */
export async function drawAlikeEverywhere(graph: SceneGraph, nodeIds: string[]) {
  return withHeadlessExport(async (renderer, kit) => withTextInkMeasurer(node => renderer.measureTextInk(node), () => {
    const letters = exportBounds(graph, nodeIds)
    const warnings: string[] = []
    for (const { id, name, type, isMask, visible, text } of graph.getAllNodes()) {
      // An outline mask hides nothing by being see-through itself. Its shapes' own paints have to say so.
      const layer = () => isMask && !nodeIds.includes(id) ? asMaskShape(graph.getNode(id)!) : graph.getNode(id)!
      if (visible && layer().fills.some(fill => fill.type === 'IMAGE' && paintShows(fill) && Object.values(fill.filters ?? {}).some(Boolean))) {
        warnings.push(`SVG leaves out picture adjustments on “${name}”. Download a PNG to keep them.`)
      }
      if (type === 'TEXT' && visible && text) {
        // A shape cut from others, or added to them, is cut or added by its letters alone.
        const isPart = graph.closest(id, node => node.type === 'BOOLEAN_OPERATION')
        const shapes = lettersAsShapes(renderer, graph, isPart ? withoutLines(layer()) : layer())
        if (!shapes && text.trim()) warnings.push(`“${name}” stays as text in an SVG, so other programs may draw it differently. A PNG or PDF keeps it exact.`)
        if (shapes) {
          if (!isPart && linedAs(layer()).some(style => style.textDecoration === 'UNDERLINE' && style.textDecorationStyle !== 'SOLID')) warnings.push(`The dotted or wavy line under “${name}” is a plain line in an SVG. A PNG or PDF keeps it exact.`)
          graph.updateNode(id, shapes)
        }
      }
      // Its line is drawn once for each paint, which only shows where the line is see-through.
      if (visible && isPaintedInTurns(layer()) && layer().strokes.some(line => line.visible && line.opacity * line.color.a < 1)) {
        warnings.push(`The see-through line around “${name}” is a little darker in an SVG. A PNG or PDF keeps it exact.`)
      }
      const changes = asDrawn(renderer, kit, graph, layer())
      if (changes) graph.updateNode(id, changes)
    }
    return { warnings, viewBox: viewBoxOf(letters, exportBounds(graph, nodeIds)) }
  }))
}
