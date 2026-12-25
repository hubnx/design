import type { Editor } from '@open-pencil/core'
import type { Fill, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { compositeOver, contrastRatio } from '@open-pencil/scene-graph/color'
import { getWorldMatrix, isTranslationOnly } from '@open-pencil/scene-graph/coordinate'
import { nodeCornerRadii, nodeHasRadius, nodeHasSmoothCorners } from '@open-pencil/scene-graph/corners'
import { intersectVisualBounds, transformedRectBounds, type VisualBounds } from '@open-pencil/scene-graph/geometry'
import { paintOrder } from '@open-pencil/scene-graph/layout'
import { clipsChildren, CLIPPING_TYPES } from '@open-pencil/scene-graph/node-defaults'
import { styleRunPieces } from '@open-pencil/scene-graph/text'
import { altTextData, getAltText, type Description } from './alt-text.ts'
import { seenFills } from './easy.ts'

export { ALT_TEXT_MAX_LENGTH, getAltText } from './alt-text.ts'

export function setAltText(editor: Editor, nodeId: string, description: Description, coalesceKey?: string) {
  const node = editor.graph.getNode(nodeId)
  if (!node) return
  const pluginData = altTextData(node, description)
  const label = 'Update alt text'
  // Easy view rolls back the entire Add text batch if the layer stays empty.
  editor.runTextEditStep(() => editor.recordEdit({ label, selection: 'restore', coalesceKey, ownStep: true },
    () => editor.updateNodeWithUndo(nodeId, { pluginData }, label)))
  return node
}

type Color = Fill['color']

function painted(fills: Fill[], color?: Color) {
  let opaque = false
  for (const fill of fills) {
    if (fill.type !== 'SOLID' || (fill.blendMode && fill.blendMode !== 'NORMAL')) return { varied: true }
    const alpha = fill.opacity * fill.color.a
    if (alpha === 1) {
      color = fill.color
      opaque = true
    } else if (color) color = compositeOver(fill.color, color, alpha)
  }
  return { color, opaque }
}

type PictureIssue = { nodeId: string; nodeName: string }
type ContrastIssue = PictureIssue & { ratio: number; required: number }

type Region = { box: VisualBounds; covers: (target: VisualBounds) => boolean }
type Layer = { box: VisualBounds } | (Region & { fills: Fill[] }) | { opacity: number } | 'end'

function insideCorner(x: number, y: number, radius: number) {
  return x >= radius || y >= radius || Math.hypot(radius - x, radius - y) <= radius
}

// Clipping can trim a rounded rectangle, but its arcs stay centred on the original bounds.
function rectangleRegion(node: SceneNode, bounds: VisualBounds, box: VisualBounds, clip?: Region): Region {
  const radii = nodeHasRadius(node) && nodeCornerRadii(node)
  function covers(target: VisualBounds): boolean {
    if (target.minX < box.minX || target.maxX > box.maxX || target.minY < box.minY || target.maxY > box.maxY) return false
    if (clip && !clip.covers(target)) return false
    if (!radii) return true
    const left = target.minX - bounds.minX
    const right = bounds.maxX - target.maxX
    const top = target.minY - bounds.minY
    const bottom = bounds.maxY - target.maxY
    return insideCorner(left, top, radii[0]) && insideCorner(right, top, radii[1]) &&
      insideCorner(right, bottom, radii[2]) && insideCorner(left, bottom, radii[3])
  }
  return { box, covers }
}

// A translucent group fades the finished result, including its own background.
function backdrop(layers: Layer[], start: number, text: VisualBounds) {
  let color: Color | undefined
  const groups: { under?: Color; opacity: number }[] = []
  function fade(ink: Color | undefined, { under, opacity }: typeof groups[number]) {
    return ink && under && compositeOver(ink, under, opacity)
  }
  for (let i = start; i < layers.length; i++) {
    const layer = layers[i]!
    if (layer === 'end') color = fade(color, groups.pop()!)
    else if ('opacity' in layer) groups.push({ under: color, opacity: layer.opacity })
    else {
      if (!intersectVisualBounds(text, layer.box)) continue
      color = 'fills' in layer && layer.covers(text) ? painted(layer.fills, color).color : undefined
    }
  }
  return { color, display: (ink: Color) => groups.reduceRight<Color | undefined>(fade, ink) }
}

export function auditDesign(graph: SceneGraph, pageId: string, editing?: SceneNode) {
  const pictures = new Map<VisualBounds, PictureIssue>()
  const contrast = new Map<VisualBounds, ContrastIssue>()

  const layers: Layer[] = []

  function checkText(node: SceneNode, box: VisualBounds, fills: Fill[], start: number) {
    const { color: background, display } = backdrop(layers, start, box)
    const behind = background && display(background)
    if (!background || !behind) return
    for (const piece of styleRunPieces(node.styleRuns, node.text.length)) {
      if (!node.text.slice(piece.start, piece.end).trim()) continue
      const { fills: own, fontSize = node.fontSize, fontWeight = node.fontWeight } = piece.style ?? {}
      const paints = own ? seenFills(graph, node, own) : fills
      if (!paints.length) continue
      const { color } = painted(paints, background)
      const foreground = color && display(color)
      if (!foreground) continue
      const ratio = contrastRatio(foreground, behind)
      const required = fontSize >= 24 || (fontSize >= 18.67 && fontWeight >= 700) ? 3 : 4.5
      if (ratio < required) {
        contrast.set(box, { nodeId: node.id, nodeName: node.name, ratio, required })
        return
      }
    }
  }

  function visit(node: SceneNode | undefined, clip?: Region, start = 0, fading = false) {
    if (!node?.visible || !node.opacity) return
    const matrix = getWorldMatrix(node, graph)
    const bounds = transformedRectBounds(matrix, { x: 0, y: 0, width: node.width, height: node.height })
    const box = clip ? intersectVisualBounds(clip.box, bounds) : bounds
    const rectangle = box && (node.type === 'RECTANGLE' || CLIPPING_TYPES.has(node.type)) &&
      isTranslationOnly(matrix) && !nodeHasSmoothCorners(node) ? rectangleRegion(node, bounds, box, clip) : undefined
    if (clipsChildren(node)) {
      if (!box) return
      clip = rectangle ?? { box, covers: () => false }
    }
    const fills = seenFills(graph, node)
    if (box && fills.some(fill => fill.type === 'IMAGE')) {
      const { text, decorative } = getAltText(node)
      if ((!text && !decorative) || node === editing) pictures.set(box, { nodeId: node.id, nodeName: node.name })
    }
    if (node.opacity < 1) {
      layers.push({ opacity: node.opacity })
      fading = true
    }
    if (box && node.type === 'TEXT') checkText(node, box, fills, start)
    if (box && fills.length && (node.type !== 'TEXT' || painted(fills).varied)) {
      const normal = rectangle && ['NORMAL', 'PASS_THROUGH'].includes(node.blendMode)
      if (normal && !fading && painted(fills).opaque) {
        start = layers.length
        for (const issues of [pictures, contrast]) {
          for (const area of issues.keys()) if (rectangle.covers(area)) issues.delete(area)
        }
      }
      layers.push(normal ? { ...rectangle, fills } : { box })
    }
    for (const id of paintOrder(node)) visit(graph.getNode(id), clip, start, fading)
    if (node.opacity < 1) layers.push('end')
  }

  visit(graph.getNode(pageId))
  return { pictures: Array.from(pictures.values()), contrast: Array.from(contrast.values()) }
}
