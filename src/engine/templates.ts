import { designJSXRenderer } from '@open-pencil/core/design-jsx'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { bundledIcons } from './icons.ts'
import { templateName } from './template-source.ts'

export const DESIGN_PLUGIN_ID = 'hubnx-design'
export const REFLOW_FLIP_KEY = 'reflow-flip'
export const REFLOW_OPTIONAL_KEY = 'reflow-optional'

// The JSX renderer takes its icons separately from the editor. Without them it asks Iconify's servers.
export const { renderJSX } = designJSXRenderer(bundledIcons)

export async function loadTemplateIntoGraph(
  graph: SceneGraph, pageId: string, jsxSource: string, options: { x?: number; y?: number } = {},
) {
  const roots = await renderJSX(graph, jsxSource, { ...options, parentId: pageId })
  let optionalIndex = 0
  function clean(node: SceneNode) {
    const name = templateName(node.name)
    if (name === node.name) return
    const markers = node.name.slice(name.length)
    const pluginData = [...node.pluginData]
    if (markers.includes('⇄')) pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: REFLOW_FLIP_KEY, value: '1' })
    if (markers.includes('?')) pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: REFLOW_OPTIONAL_KEY, value: String(optionalIndex++) })
    graph.updateNode(node.id, { name, pluginData })
  }

  // Optional layers run from most to least needed in document order, starting afresh per placement.
  for (const root of roots) {
    const frame = graph.getNode(root.id)!
    clean(frame)
    root.name = frame.name
    for (const { node } of graph.flattenTree(root.id)) clean(node)
  }
  return roots
}
