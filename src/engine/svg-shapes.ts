import { flattenNodesToVectorProps } from '@open-pencil/core/canvas'
import type { getCanvasKit } from '@open-pencil/core/canvaskit'
import { exportBounds, withHeadlessExport } from '@open-pencil/core/io/formats/raster'
import { shownSourceIndices, shownText, withTextInkMeasurer } from '@open-pencil/core/text'
import { regenerateFillGeometry } from '@open-pencil/core/vector'
import type { Fill, SceneGraph, SceneNode, VectorNetwork, VectorRegion } from '@open-pencil/scene-graph'
import { gradientTransformInBox } from '@open-pencil/scene-graph/gradient'
import { looseSegments, regionSVGPaths } from '@open-pencil/scene-graph/vector-network'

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

/** The text as the canvas shows it: "ß" in capitals is two letters, and a word's colour is as see-through as it and its paint are. */
function asShown(text: SceneNode): SceneNode {
  const sources = shownSourceIndices(text)
  const at = (index: number) => sources.filter(source => source < index).length
  const typed = (textCase?: SceneNode['textCase']) => textCase?.startsWith('SMALL_CAPS') ? textCase : 'ORIGINAL' as const
  return {
    ...text, ...inItsOwnAxes, text: shownText(text), textCase: typed(text.textCase),
    styleRuns: text.styleRuns.map(({ start, length, style }) => ({
      start: at(start), length: at(start + length) - at(start),
      style: { ...style, textCase: typed(style.textCase ?? text.textCase),
        fills: style.fills?.map(fill => fill.type === 'SOLID' ? { ...fill, opacity: fill.opacity * fill.color.a } : fill) },
    })),
  }
}

/** A region's loops, running clockwise: an .otf font draws its letters the other way round from a line through them, and the two would cut holes in each other. */
function clockwise({ vertices, segments }: VectorNetwork, loops: number[][]) {
  let area = 0
  for (const { start, end, tangentStart, tangentEnd } of loops.flat().map(index => segments[index]!)) {
    const [a, b] = [vertices[start]!, vertices[end]!]
    const points = [a, { x: a.x + tangentStart.x, y: a.y + tangentStart.y }, { x: b.x + tangentEnd.x, y: b.y + tangentEnd.y }, b]
    for (let at = 1; at < 4; at++) area += points[at - 1]!.x * points[at]!.y - points[at]!.x * points[at - 1]!.y
  }
  return area < 0 ? loops.map(loop => loop.toReversed()) : loops
}

/** A text's letters as shapes in its own box, so its turn, shadow and outline stay as they are. */
function lettersAsShapes(renderer: Renderer, graph: SceneGraph, text: SceneNode): Partial<SceneNode> | null {
  if (text.textPathData) return null
  const flat = flattenNodesToVectorProps(renderer, graph, [asShown(text)])
  if (!flat?.vectorNetwork) return null
  const { x, y, vectorNetwork } = flat
  const network = { ...vectorNetwork, vertices: vectorNetwork.vertices.map(point => ({ ...point, x: point.x + x, y: point.y + y })) }
  const words: VectorRegion[] = []
  for (const region of network.regions) {
    const fills = refit(region.fills ?? flat.fills, flat, boxOf(text))
    const loops = clockwise(network, region.loops)
    const last = words.at(-1)
    if (last && JSON.stringify(last.fills) === JSON.stringify(fills)) last.loops.push(...loops)
    else words.push({ windingRule: 'NONZERO', loops, fills })
  }
  return { type: 'VECTOR', vectorNetwork: { ...network, regions: words }, fillGeometry: [] }
}

/** Each region with its own paints and outline: the engine leaves out other shapes' fill rule, which fills their holes. */
function regionsApart(kit: CanvasKit, vector: SceneNode): Partial<SceneNode> | null {
  const { fills, fillGeometry, strokes, strokeGeometry, vectorNetwork: network } = vector
  if (!network?.regions.length) return null
  // Saved outlines leave out the lines that enclose nothing. Without outlines, the regions are traced and the lines stay.
  const hasLines = strokes.length > 0 && !strokeGeometry.length && looseSegments(network).length > 0
  const saved = fillGeometry.length ? fillGeometry : regenerateFillGeometry(network, [{ windingRule: 'NONZERO', commandsBlob: new Uint8Array() }])
  if (!hasLines && saved.length !== network.regions.length) return null
  const paths = regionSVGPaths(network)
  return {
    fillGeometry: hasLines ? [] : saved,
    vectorNetwork: { ...network, regions: network.regions.map((region, at) => ({ ...region, fills: fillsForPath(kit, vector, region.fills ?? fills, paths[at]!) })) },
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
 * fonts, holes stay holes, and gradients stay where they are. Answers with the picture's view box, and with the text the
 * engine can't outline: emoji, Arabic, Hindi and text on a path.
 */
export async function drawAlikeEverywhere(graph: SceneGraph, nodeIds: string[]) {
  return withHeadlessExport(async (renderer, kit) => withTextInkMeasurer(node => renderer.measureTextInk(node), () => {
    const letters = exportBounds(graph, nodeIds)
    const stillText: SceneNode[] = []
    for (const node of graph.getAllNodes()) {
      if (node.type === 'TEXT' && node.visible && node.text.trim()) {
        const shapes = lettersAsShapes(renderer, graph, node)
        if (shapes) graph.updateNode(node.id, shapes)
        else stillText.push(node)
      }
      const changes = asDrawn(renderer, kit, graph, graph.getNode(node.id)!)
      if (changes) graph.updateNode(node.id, changes)
    }
    return { stillText, viewBox: viewBoxOf(letters, exportBounds(graph, nodeIds)) }
  }))
}
