import { flattenNodesToVectorProps } from '@open-pencil/core/canvas'
import { withHeadlessExport } from '@open-pencil/core/io/formats/raster'
import { regenerateFillGeometry } from '@open-pencil/core/vector'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { hasRegionFills, looseSegments } from '@open-pencil/scene-graph/vector-network'

type Renderer = Parameters<typeof flattenNodesToVectorProps>[0]

/** A text's letters as shapes in its own box, so its turn, shadow and outline stay as they are. */
function lettersAsShapes(renderer: Renderer, graph: SceneGraph, text: SceneNode): Partial<SceneNode> | null {
  if (text.textPathData) return null
  const flat = flattenNodesToVectorProps(renderer, graph, [{ ...text, x: 0, y: 0, rotation: 0, flipX: false, flipY: false }])
  if (!flat?.vectorNetwork) return null
  const { fills, vectorNetwork, x, y } = flat
  const network = { ...vectorNetwork, vertices: vectorNetwork.vertices.map(point => ({ ...point, x: point.x + x, y: point.y + y })) }
  // One shape for all letters of one colour: a gradient runs over the whole text, not over each letter.
  if (!hasRegionFills(network)) network.regions = [{ windingRule: 'NONZERO', loops: network.regions.flatMap(region => region.loops) }]
  return { type: 'VECTOR', fills, vectorNetwork: network, fillGeometry: [] }
}

/** The engine writes a shape's path without its fill rule, which fills its holes, unless the shape carries outlines or its regions carry paints. */
function withHoles({ fills, fillGeometry, vectorNetwork: network }: SceneNode): Partial<SceneNode> | null {
  if (!network?.regions.some(region => region.windingRule === 'EVENODD') || fillGeometry.length || hasRegionFills(network)) return null
  return looseSegments(network).length
    // Outlines would leave out the lines that enclose nothing.
    ? { vectorNetwork: { ...network, regions: network.regions.map(region => ({ ...region, fills })) } }
    : { fillGeometry: regenerateFillGeometry(network, [{ windingRule: 'EVENODD', commandsBlob: new Uint8Array() }]) }
}

/**
 * Makes an export's own copy of a design draw the same in every program: its text becomes shapes, since an SVG holds no
 * fonts, and holes stay holes. Answers with the text the engine can't outline: emoji, Arabic, Hindi and text on a path.
 */
export async function drawAlikeEverywhere(graph: SceneGraph) {
  return withHeadlessExport(async renderer => {
    const stillText: SceneNode[] = []
    for (const node of graph.getAllNodes()) {
      const isText = node.type === 'TEXT' && node.visible && !!node.text.trim()
      const changes = isText ? lettersAsShapes(renderer, graph, node) : withHoles(node)
      if (changes) graph.updateNode(node.id, changes)
      else if (isText) stillText.push(node)
    }
    return stillText
  })
}
