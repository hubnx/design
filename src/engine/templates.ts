import { designJSXRenderer } from '@open-pencil/core/design-jsx'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { bundledIcons } from './icons.ts'
import type { TemplateTree } from './template-tree.ts'
import { templateName } from './template-source.ts'

export const DESIGN_PLUGIN_ID = 'hubnx-design'
export const REFLOW_FLIP_KEY = 'reflow-flip'
export const REFLOW_OPTIONAL_KEY = 'reflow-optional'

// The JSX renderer takes its icons separately from the editor. Without them it asks Iconify's servers.
export const { renderJSX, renderRoots } = designJSXRenderer(bundledIcons)

/** Places a template from its tree (template-tree.ts), never its JSX text, so the editor runs under the site's CSP. */
export async function loadTemplateIntoGraph(
  graph: SceneGraph, pageId: string, tree: TemplateTree, options: { x?: number; y?: number } = {},
) {
  // A copy: one imported tree serves every placement of its template.
  const roots = await renderRoots(graph, structuredClone(tree), { ...options, parentId: pageId })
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
