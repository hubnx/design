import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { copySources, findInstanceAncestor, resolveCopyPath } from '@open-pencil/scene-graph/instances'
import { DESIGN_PLUGIN_ID } from './templates.ts'

export const ALT_TEXT_MAX_LENGTH = 250
const TEXT_KEY = 'alt-text'
const DECORATIVE_KEY = 'alt-decorative'

export function getAltText(node: SceneNode) {
  const read = (key: string) => node.pluginData.find(entry => entry.pluginId === DESIGN_PLUGIN_ID && entry.key === key)?.value
  return { text: read(TEXT_KEY)?.trim() ?? '', decorative: read(DECORATIVE_KEY) === '1' }
}

export type Description = { text?: string; decorative?: boolean }

export function altTextData(node: SceneNode, description: Description) {
  const pluginData = node.pluginData.filter(({ pluginId, key }) =>
    pluginId !== DESIGN_PLUGIN_ID || (key !== TEXT_KEY && key !== DECORATIVE_KEY))
  const text = description.text?.trim().slice(0, ALT_TEXT_MAX_LENGTH)
  if (text) pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: TEXT_KEY, value: text })
  if (description.decorative) pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: DECORATIVE_KEY, value: '1' })
  return pluginData
}

// A .fig rebuilds instance children from their component. Only the outer instance has
// its own plugin data in the file, and only the source layer IDs survive reopening.
export function keepInstanceAltText(graph: SceneGraph, node: SceneNode) {
  const path: string[] = []
  let layer = node
  while (layer.parentId) {
    const owner = findInstanceAncestor(graph, layer.parentId)
    if (!owner) break
    const source = Array.from(copySources(graph, layer), id => graph.getNode(id)).find(candidate =>
      candidate?.type === layer.type && candidate.parentId && !findInstanceAncestor(graph, candidate.parentId))
    if (!source) return
    path.unshift(source.id)
    layer = owner
  }
  if (!path.length) return
  const suffix = '/' + path.join('/')
  const kept = layer.pluginData.filter(({ pluginId, key }) => pluginId !== DESIGN_PLUGIN_ID ||
    (key !== TEXT_KEY + suffix && key !== DECORATIVE_KEY + suffix))
  const { decorative, text } = getAltText(node)
  // An empty override clears an inherited description when a picture is replaced.
  kept.push({ pluginId: DESIGN_PLUGIN_ID, key: (decorative ? DECORATIVE_KEY : TEXT_KEY) + suffix, value: decorative ? '1' : text })
  graph.updateNode(layer.id, { pluginData: kept })
}

// Pages after the first load on demand. Returning to a page must leave edits alone.
const restored = new WeakSet<SceneNode>()
export function restoreInstanceAltText(graph: SceneGraph) {
  for (const ids of graph.instanceIndex.values()) for (const id of ids) {
    const instance = graph.getNode(id)!
    if (restored.has(instance)) continue
    restored.add(instance)
    for (const { pluginId, key, value } of instance.pluginData) {
      if (pluginId !== DESIGN_PLUGIN_ID) continue
      const [kind, ...path] = key.split('/')
      if (!path.length || (kind !== TEXT_KEY && kind !== DECORATIVE_KEY)) continue
      const copy = resolveCopyPath(graph, instance, path)
      if (!copy) continue
      const description = kind === TEXT_KEY ? { text: value } : { decorative: true }
      graph.applyImportedStateDuring(() => graph.updateNode(copy.id, { pluginData: altTextData(copy, description) }))
    }
  }
}
