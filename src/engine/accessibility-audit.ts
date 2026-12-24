import type { Editor } from '@open-pencil/core'
import type { Fill, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { compositeOver, contrastRatio } from '@open-pencil/scene-graph/color'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import { intersectVisualBounds, transformedRectBounds, type VisualBounds } from '@open-pencil/scene-graph/geometry'
import { paintOrder } from '@open-pencil/scene-graph/layout'
import { seenFills } from './easy.ts'
import { DESIGN_PLUGIN_ID } from './templates.ts'

export const ALT_TEXT_MAX_LENGTH = 250
const TEXT_KEY = 'alt-text'
const DECORATIVE_KEY = 'alt-decorative'

export function getAltText(node: SceneNode) {
  const read = (key: string) => node.pluginData.find(entry => entry.pluginId === DESIGN_PLUGIN_ID && entry.key === key)?.value
  return { text: read(TEXT_KEY)?.trim() ?? '', decorative: read(DECORATIVE_KEY) === '1' }
}

export function setAltText(editor: Editor, nodeId: string, description: { text?: string; decorative?: boolean }, coalesceKey?: string) {
  const node = editor.graph.getNode(nodeId)
  if (!node) return
  const pluginData = node.pluginData.filter(({ pluginId, key }) =>
    pluginId !== DESIGN_PLUGIN_ID || (key !== TEXT_KEY && key !== DECORATIVE_KEY))
  const text = description.text?.trim().slice(0, ALT_TEXT_MAX_LENGTH)
  if (text) pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: TEXT_KEY, value: text })
  if (description.decorative) pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: DECORATIVE_KEY, value: '1' })
  const label = 'Update alt text'
  editor.recordEdit({ label, selection: 'restore', coalesceKey }, () => editor.updateNodeWithUndo(nodeId, { pluginData }, label))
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

export function auditDesign(graph: SceneGraph, pageId: string, editing?: SceneNode) {
  const pictures: PictureIssue[] = []
  const contrast: ContrastIssue[] = []

  const obstacles: VisualBounds[] = []
  const bounds = (node: SceneNode) => transformedRectBounds(getWorldMatrix(node, graph),
    { x: 0, y: 0, width: node.width, height: node.height })

  const unchanged = (color: Color): Color | undefined => color
  function visit(node: SceneNode | undefined, background?: Color, display = unchanged, start = 0) {
    if (!node?.visible || !node.opacity) return
    const fills = seenFills(graph, node)
    if (fills.some(fill => fill.type === 'IMAGE')) {
      const { text, decorative } = getAltText(node)
      if ((!text && !decorative) || node === editing) pictures.push({ nodeId: node.id, nodeName: node.name })
    }
    // A translucent group fades the finished result, including its own background.
    const throughLayer = node.opacity === 1 ? display : (color: Color) =>
      background && display(compositeOver(color, background, node.opacity))
    const { color, opaque, varied } = painted(fills, background)
    if (node.type === 'TEXT' && node.text.trim() && fills.length && color && background) {
      if (start < obstacles.length) {
        const box = bounds(node)
        for (let i = start; i < obstacles.length; i++) if (intersectVisualBounds(obstacles[i]!, box)) return
      }
      const foreground = throughLayer(color)
      const behind = display(background)
      if (foreground && behind) {
        const ratio = contrastRatio(foreground, behind)
        const large = node.fontSize >= 24 || (node.fontSize >= 18.67 && node.fontWeight >= 700)
        const required = large ? 3 : 4.5
        if (ratio < required) contrast.push({ nodeId: node.id, nodeName: node.name, ratio, required })
      }
    }

    // Earlier pictures and gradients can lie behind later siblings, even inside a group.
    if (varied) obstacles.push(bounds(node))
    if (!node.childIds.length) return
    if (throughLayer === unchanged && opaque) start = obstacles.length
    for (const id of paintOrder(node)) visit(graph.getNode(id), color, throughLayer, start)
  }

  visit(graph.getNode(pageId))
  return { pictures, contrast }
}
