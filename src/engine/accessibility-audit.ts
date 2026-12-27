import type { Editor } from '@open-pencil/core'
import { getTextMeasurer } from '@open-pencil/core/layout'
import type { Fill, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { compositeOver, contrastRatio } from '@open-pencil/scene-graph/color'
import { getWorldMatrix, isTranslationOnly } from '@open-pencil/scene-graph/coordinate'
import { nodeCornerRadii, nodeHasRadius, nodeHasSmoothCorners } from '@open-pencil/scene-graph/corners'
import { intersectVisualBounds, transformedRectBounds, unionVisualBounds, type VisualBounds } from '@open-pencil/scene-graph/geometry'
import { paintOrder } from '@open-pencil/scene-graph/layout'
import { isVisibleMask, maskRuns } from '@open-pencil/scene-graph/masks'
import { clipsChildren, CLIPPING_TYPES } from '@open-pencil/scene-graph/node-defaults'
import { paintShows } from '@open-pencil/scene-graph/paints'
import { styleRunPieces } from '@open-pencil/scene-graph/text'
import { altTextData, getAltText, updateFollowingDescriptions, type Description } from './alt-text.ts'
import { seenFills } from './easy.ts'

export { ALT_TEXT_MAX_LENGTH, getAltText } from './alt-text.ts'

export function setAltText(editor: Editor, nodeId: string, description: Description, coalesceKey?: string) {
  const node = editor.graph.getNode(nodeId)
  if (!node) return
  const pluginData = altTextData(editor.graph, node, description)
  const label = 'Update alt text'
  // Easy view rolls back the entire Add text batch if the layer stays empty.
  editor.runTextEditStep(() => editor.recordEdit({ label, selection: 'restore', coalesceKey, ownStep: true }, () => {
    const component = editor.graph.closest(nodeId, layer => layer.type === 'COMPONENT')
    if (component) updateFollowingDescriptions(editor.graph, node, component, { description })
    editor.updateNodeWithUndo(nodeId, { pluginData }, label)
  }))
  return node
}

type Color = Fill['color']

function painted(fills: Fill[], color?: Color) {
  let opacity = 0
  for (const fill of fills) {
    if (fill.type !== 'SOLID' || (fill.blendMode && fill.blendMode !== 'NORMAL')) return { varied: true }
    const alpha = fill.opacity * fill.color.a
    opacity += (1 - opacity) * alpha
    if (alpha === 1) color = fill.color
    else if (color) color = compositeOver(fill.color, color, alpha)
  }
  return { color, opacity }
}

type PictureIssue = { nodeId: string; nodeName: string }
type ContrastIssue = PictureIssue & { ratio: number; required: number }

type Region = { box: VisualBounds; covers: (target: VisualBounds, portion?: 'any' | 'all') => boolean }
type Layer = { box: VisualBounds } | (Region & { fills: Fill[]; unobstructed: (area: VisualBounds) => boolean }) | { opacity: number } | 'end'

function insideCorner(x: number, y: number, radius: number) {
  return x >= radius || y >= radius || Math.hypot(radius - x, radius - y) <= radius
}

// Clipping can trim a rounded rectangle, but its arcs stay centred on the original bounds.
function rectangleRegion(node: SceneNode, bounds: VisualBounds, box: VisualBounds, clip?: Region): Region {
  const radii = nodeHasRadius(node) && nodeCornerRadii(node)
  function covers(target: VisualBounds, portion: 'any' | 'all' = 'all'): boolean {
    if (target.minX < box.minX || target.maxX > box.maxX || target.minY < box.minY || target.maxY > box.maxY) return false
    if (clip && !clip.covers(target, portion)) return false
    if (!radii) return true
    // For any visible area, test the point farthest from each cut corner.
    const left = (portion === 'any' ? target.maxX : target.minX) - bounds.minX
    const right = bounds.maxX - (portion === 'any' ? target.minX : target.maxX)
    const top = (portion === 'any' ? target.maxY : target.minY) - bounds.minY
    const bottom = bounds.maxY - (portion === 'any' ? target.minY : target.maxY)
    return insideCorner(left, top, radii[0]) && insideCorner(right, top, radii[1]) &&
      insideCorner(right, bottom, radii[2]) && insideCorner(left, bottom, radii[3])
  }
  return { box, covers }
}

// A translucent group fades the finished result, including its own background.
type Group = { under?: Color; opacity: number }
function paintLayers(layers: Layer[], text: VisualBounds, start: number, end: number, groups: Group[], ink?: Color) {
  let color = ink
  for (let i = start; i < end; i++) {
    const layer = layers[i]!
    if (layer === 'end') {
      const { under, opacity } = groups.pop()!
      color = color && under && compositeOver(color, under, opacity)
    } else if ('opacity' in layer) groups.push({ under: color, opacity: layer.opacity })
    else if ('fills' in layer && layer.covers(text) && (!ink || layer.unobstructed(text))) {
      const paint = painted(layer.fills, color)
      if (!ink || !paint.varied) color = paint.color
    } else if (!ink && intersectVisualBounds(text, layer.box)) {
      color = undefined
    }
  }
  return color
}

type Area = VisualBounds & { position: number }

export function auditDesign(graph: SceneGraph, pageId: string, editing?: SceneNode) {
  const pictures = new Map<Area, PictureIssue>()
  const texts = new Map<Area, () => void>()
  const contrast: ContrastIssue[] = []

  const layers: Layer[] = []

  function paintedChild(child: SceneNode): boolean {
    return child.visible && child.opacity > 0 && !child.isMask && canPaint(child)
  }

  function canPaint(node: SceneNode): boolean {
    if (node.type === 'TEXT' && !node.text.trim()) return false
    // Text runs and vector regions can have their own paints.
    if (node.effects.some(effect => effect.visible) || node.styleRuns.length || node.vectorNetwork) return true
    return node.fills.some(paintShows) || node.strokes.some(paintShows) || node.childIds.some(id => paintedChild(graph.getNode(id)!))
  }

  function checkText(node: SceneNode, box: Area, fills: Fill[], start: number) {
    const groups: Group[] = []
    const background = paintLayers(layers, box, start, box.position, groups)
    // Later solid layers tint both the letters and the paper seen between them.
    const display = (ink: Color) => paintLayers(layers, box, box.position, layers.length, groups.slice(), ink)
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
        contrast.push({ nodeId: node.id, nodeName: node.name, ratio, required })
        return
      }
    }
  }

  function layerBounds(node: SceneNode) {
    return transformedRectBounds(getWorldMatrix(node, graph), { x: 0, y: 0, width: node.width, height: node.height })
  }

  function visit(node: SceneNode | undefined, clip?: Region, start = 0, groupStart = 0) {
    if (!node?.visible || !node.opacity || node.isMask) return
    const matrix = getWorldMatrix(node, graph)
    const measured = node.type === 'TEXT' && node.textAlignHorizontal === 'CENTER'
      ? getTextMeasurer()?.(node, node.width) : null
    const width = measured?.width ?? node.width
    const bounds = transformedRectBounds(matrix, { x: (node.width - width) / 2, y: 0, width, height: node.height })
    const clipped = clip ? intersectVisualBounds(clip.box, bounds) : bounds
    const box = clipped && (!clip || clip.covers(clipped, 'any')) ? { ...clipped, position: layers.length } : null
    const rectangle = box && (node.type === 'RECTANGLE' || CLIPPING_TYPES.has(node.type)) &&
      isTranslationOnly(matrix) && !nodeHasSmoothCorners(node) ? rectangleRegion(node, bounds, box, clip) : undefined
    if (clipsChildren(node)) {
      if (!box) return
      clip = rectangle ?? { box, covers: (_, portion) => portion === 'any' }
    }
    if (node.opacity < 1) {
      groupStart = layers.push({ opacity: node.opacity })
      if (box) box.position = groupStart
    }
    const fills = seenFills(graph, node)
    if (box && fills.some(fill => fill.type === 'IMAGE')) {
      const { text, decorative } = getAltText(node)
      if ((!text && !decorative) || node === editing) pictures.set(box, { nodeId: node.id, nodeName: node.name })
    }
    if (box && node.type === 'TEXT') texts.set(box, () => checkText(node, box, fills, start))
    const children = paintOrder(node).map(id => graph.getNode(id)!)
    if (box && fills.length && (node.type !== 'TEXT' || painted(fills).varied)) {
      const normal = rectangle && ['NORMAL', 'PASS_THROUGH'].includes(node.blendMode)
      const obstructions = children.filter(paintedChild)
      const unobstructed = (area: VisualBounds) => !obstructions.some(child => intersectVisualBounds(area, layerBounds(child)))
      if (normal && painted(fills).opacity === 1) {
        if (!groupStart) start = layers.length
        for (const issues of [pictures, texts]) {
          for (const area of issues.keys()) if (area.position >= groupStart && rectangle.covers(area)) issues.delete(area)
        }
      }
      layers.push(normal ? { ...rectangle, fills, unobstructed } : { box })
    }
    let next = 0
    for (const run of maskRuns(children, isVisibleMask)) {
      for (; next < run.start; next++) visit(children[next], clip, start, groupStart)
      next = run.end
      const masks = children.slice(run.start, run.maskedStart).filter(mask =>
        mask.maskType !== 'ALPHA' || (mask.opacity > 0 && canPaint(mask)))
      if (!masks.length) continue
      const bounds = masks.reduce<VisualBounds | null>((area, mask) => unionVisualBounds(area, layerBounds(mask)), null)!
      const box = clip ? intersectVisualBounds(clip.box, bounds) : bounds
      if (!box) continue
      // The bounds limit what can show, but don't prove a mask is opaque.
      const mask = masks[0]!
      const rectangleMask = masks.length === 1 && mask.type === 'RECTANGLE' && mask.maskType === 'ALPHA' &&
        isTranslationOnly(getWorldMatrix(mask, graph)) && !nodeHasSmoothCorners(mask)
      const fillOpacity = rectangleMask && painted(seenFills(graph, mask)).opacity
      const masked: Region = fillOpacity ? rectangleRegion(mask, bounds, box, clip)
        : { box, covers: (area, portion) => portion === 'any' && (!clip || clip.covers(area, portion)) }
      const opacity = fillOpacity ? fillOpacity * mask.opacity : 1
      const maskGroup = opacity < 1 ? layers.push({ opacity }) : groupStart
      for (let i = run.maskedStart; i < run.end; i++) visit(children[i], masked, start, maskGroup)
      if (opacity < 1) layers.push('end')
    }
    for (; next < children.length; next++) visit(children[next], clip, start, groupStart)
    if (node.opacity < 1) layers.push('end')
  }

  visit(graph.getNode(pageId))
  for (const check of texts.values()) check()
  return { pictures: Array.from(pictures.values()), contrast }
}
