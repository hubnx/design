import { designJSXRenderer } from '@open-pencil/core/design-jsx'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { computeImageHash } from '@open-pencil/scene-graph/images'
import { stillFramePaint } from '@open-pencil/scene-graph/paints'
import { pictureUrl } from '../templates/paths.ts'
import { bundledIcons } from './icons.ts'
import type { TemplateTree } from './template-tree.ts'
import { templateName } from './template-source.ts'

export const DESIGN_PLUGIN_ID = 'hubnx-design'
export const REFLOW_FLIP_KEY = 'reflow-flip'
export const REFLOW_OPTIONAL_KEY = 'reflow-optional'

// The JSX renderer takes its icons separately from the editor. Without them it asks Iconify's servers.
export const { renderJSX, renderRoots } = designJSXRenderer(bundledIcons)

// A photo that can't be had isn't worth losing the design for: its layer keeps the gradient it was drawn with.
async function fetchPicture(name: string) {
  try {
    const response = await fetch(pictureUrl(name), { signal: AbortSignal.timeout(10_000) })
    if (response.ok) return new Uint8Array(await response.arrayBuffer())
    console.error('design.template.picture_failed', name, response.status)
  } catch (error) { console.error('design.template.picture_failed', name, error) }
}

type Placement = {
  x?: number
  y?: number
  /** The template's photos by layer name, from templates/pictures.json. */
  pictures?: Record<string, string>
  readPicture?: (name: string) => Promise<Uint8Array | undefined>
}

/** Places a template from its tree (template-tree.ts), never its JSX text, so the editor runs under the site's CSP. */
export async function loadTemplateIntoGraph(
  graph: SceneGraph, pageId: string, tree: TemplateTree, { x, y, pictures = {}, readPicture = fetchPicture }: Placement = {},
) {
  // All here before anything is placed, so no design is saved or downloaded with a photo still to come.
  const photos = new Map(await Promise.all(
    Object.entries(pictures).map(async ([layer, name]) => [layer, await readPicture(name)] as const)))
  // A copy: one imported tree serves every placement of its template.
  const roots = await renderRoots(graph, structuredClone(tree), { x, y, parentId: pageId })
  let optionalIndex = 0
  function clean(node: SceneNode) {
    const name = templateName(node.name)
    const photo = photos.get(name)
    if (photo) {
      const hash = computeImageHash(photo)
      graph.images.set(hash, photo)
      graph.updateNode(node.id, { fills: [...node.fills, stillFramePaint(hash)] })
    }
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
