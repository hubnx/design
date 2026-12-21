import type { Editor } from '@open-pencil/core'
import type { Fill, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { paintShows } from '@open-pencil/scene-graph/paints'
import { DESIGN_PLUGIN_ID } from './templates.ts'

export const ALT_TEXT_MAX_LENGTH = 250
const TEXT_KEY = 'alt-text'
const DECORATIVE_KEY = 'alt-decorative'

export function getAltText(node: SceneNode) {
  const read = (key: string) => node.pluginData.find(entry => entry.pluginId === DESIGN_PLUGIN_ID && entry.key === key)?.value
  return { text: read(TEXT_KEY)?.trim() ?? '', decorative: read(DECORATIVE_KEY) === '1' }
}

export function setAltText(editor: Editor, nodeId: string, description: { text?: string; decorative?: boolean }) {
  const node = editor.graph.getNode(nodeId)!
  const pluginData = node.pluginData.filter(({ pluginId, key }) =>
    pluginId !== DESIGN_PLUGIN_ID || (key !== TEXT_KEY && key !== DECORATIVE_KEY))
  const text = description.text?.trim().slice(0, ALT_TEXT_MAX_LENGTH)
  if (text) pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: TEXT_KEY, value: text })
  if (description.decorative) pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: DECORATIVE_KEY, value: '1' })
  const label = 'Update alt text'
  editor.recordEdit({ label, selection: 'restore' }, () => editor.updateNodeWithUndo(nodeId, { pluginData }, label))
}

type RGB = Pick<Fill['color'], 'r' | 'g' | 'b'>

function relativeLuminance({ r, g, b }: RGB) {
  const linear = (c: number) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

export function contrastRatio(foreground: RGB, background: RGB) {
  const first = relativeLuminance(foreground)
  const second = relativeLuminance(background)
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

function composite(fill: Fill, background: RGB, opacity = 1) {
  const alpha = fill.opacity * fill.color.a * opacity
  const mix = (key: keyof RGB) => alpha * fill.color[key] + (1 - alpha) * background[key]
  return { r: mix('r'), g: mix('g'), b: mix('b') }
}

function childBackground(fills: Fill[], behind?: RGB): RGB | undefined {
  // Empty groups inherit the background. Pictures, gradients and layered paints obscure it.
  const [fill] = fills
  if (!fill) return behind
  if (fills.length > 1 || fill.type !== 'SOLID') return
  if (fill.opacity * fill.color.a === 1) return fill.color
  if (behind) return composite(fill, behind)
}

type PictureIssue = { nodeId: string; nodeName: string }
type ContrastIssue = PictureIssue & { ratio: number; required: number }

export function auditDesign(graph: SceneGraph, pageId: string) {
  const pictures: PictureIssue[] = []
  const contrast: ContrastIssue[] = []

  function visit(node: SceneNode, background?: RGB) {
    if (!node.visible || !node.opacity) return
    const fills = node.fills.filter(paintShows)
    if (fills.some(fill => fill.type === 'IMAGE')) {
      const { text, decorative } = getAltText(node)
      if (!text && !decorative) pictures.push({ nodeId: node.id, nodeName: node.name })
    }
    if (node.type === 'TEXT' && background) {
      const solid = fills.find(fill => fill.type === 'SOLID')
      if (solid) {
        const ratio = contrastRatio(composite(solid, background, node.opacity), background)
        const large = node.fontSize >= 24 || (node.fontSize >= 18.67 && node.fontWeight >= 700)
        const required = large ? 3 : 4.5
        if (ratio < required) contrast.push({ nodeId: node.id, nodeName: node.name, ratio, required })
      }
    }

    if (!node.childIds.length) return
    const behindChildren = childBackground(fills, background)
    for (const child of graph.getChildren(node.id)) visit(child, behindChildren)
  }

  visit(graph.getNode(pageId)!)
  return { pictures, contrast }
}
