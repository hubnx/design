import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { imagePaintHashes } from '@open-pencil/scene-graph/images'
import { copySources, findInstanceAncestor, resolveCopyPath } from '@open-pencil/scene-graph/instances'
import { DESIGN_PLUGIN_ID } from './templates.ts'

export const ALT_TEXT_MAX_LENGTH = 250
const TEXT_KEY = 'alt-text'
const DECORATIVE_KEY = 'alt-decorative'
const OVERRIDE_KEY = 'alt-override'

export function getAltText(node: SceneNode) {
  const read = (key: string) => node.pluginData.find(entry => entry.pluginId === DESIGN_PLUGIN_ID && entry.key === key)?.value
  return { text: read(TEXT_KEY)?.trim() ?? '', decorative: read(DECORATIVE_KEY) === '1' }
}

export type Description = { text?: string; decorative?: boolean }

export function altTextData(graph: SceneGraph, node: SceneNode, description: Description) {
  const pluginData = node.pluginData.filter(({ pluginId, key }) =>
    pluginId !== DESIGN_PLUGIN_ID || (key !== TEXT_KEY && key !== DECORATIVE_KEY && key !== OVERRIDE_KEY))
  const text = description.text?.trim().slice(0, ALT_TEXT_MAX_LENGTH)
  if (text) pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: TEXT_KEY, value: text })
  if (description.decorative) pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: DECORATIVE_KEY, value: '1' })
  // The clipboard carries the children too. Distinguish an explicit edit (even a clear) from a mark copied from the original.
  if (node.parentId && findInstanceAncestor(graph, node.parentId)) {
    pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: OVERRIDE_KEY, value: '1' })
  }
  return pluginData
}

function hasOverride(node: SceneNode) {
  return node.pluginData.some(entry => entry.pluginId === DESIGN_PLUGIN_ID && entry.key === OVERRIDE_KEY)
}

function isStoredOverride({ pluginId, key }: SceneNode['pluginData'][number]) {
  return pluginId === DESIGN_PLUGIN_ID && (key.startsWith(TEXT_KEY + '/') || key.startsWith(DECORATIVE_KEY + '/'))
}

// A .fig rebuilds instance children from their component. Only the outer instance has
// its own plugin data in the file, and only the source layer IDs survive reopening.
function overrideEntry(graph: SceneGraph, node: SceneNode) {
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
  const { decorative, text } = getAltText(node)
  return { pluginId: DESIGN_PLUGIN_ID, key: (decorative ? DECORATIVE_KEY : TEXT_KEY) + suffix, value: decorative ? '1' : text }
}

// Rebuild paths from the surviving copies. A paste assigns new source IDs and a deletion leaves no copy.
export function keepInstanceAltText(graph: SceneGraph) {
  restoreInstanceAltText(graph)
  for (const ids of graph.instanceIndex.values()) for (const id of ids) {
    const instance = graph.getNode(id)!
    if (instance.parentId && findInstanceAncestor(graph, instance.parentId)) continue
    const stored = instance.pluginData.filter(isStoredOverride)
    const current: SceneNode['pluginData'] = []
    for (const { node } of graph.flattenTree(id)) {
      if (!hasOverride(node)) continue
      const entry = overrideEntry(graph, node)
      if (entry) current.push(entry)
    }
    if (stored.length === current.length && stored.every(({ key, value }, i) =>
      current[i]!.key === key && current[i]!.value === value)) continue
    const pluginData = instance.pluginData.filter(entry => !isStoredOverride(entry)).concat(current)
    graph.updateNode(id, { pluginData })
  }
}

// Pages after the first load on demand. Returning to a page must leave edits alone.
const restored = new WeakSet<SceneNode>()
export function restoreInstanceAltText(graph: SceneGraph) {
  let orphaned = false
  for (const ids of graph.instanceIndex.values()) for (const id of ids) {
    const instance = graph.getNode(id)!
    if (restored.has(instance)) continue
    restored.add(instance)
    for (const { key, value } of instance.pluginData.filter(isStoredOverride)) {
      const [kind, ...path] = key.split('/')
      const copy = resolveCopyPath(graph, instance, path)
      if (!copy) { orphaned = true; continue }
      if (hasOverride(copy)) continue
      const description = kind === TEXT_KEY ? { text: value } : { decorative: true }
      graph.applyImportedStateDuring(() => graph.updateNode(copy.id, { pluginData: altTextData(graph, copy, description) }))
    }
    for (const [id, fields] of instance.instanceOverrides.descendants) {
      if (!fields.has('fills')) continue
      const copy = graph.getNode(id)
      if (!copy?.componentId || hasOverride(copy)) continue
      const source = graph.getNode(copy.componentId)
      if (source && imagePaintHashes(source.fills).join() !== imagePaintHashes(copy.fills).join()) {
        graph.applyImportedStateDuring(() => graph.updateNode(id, { pluginData: altTextData(graph, copy, {}) }))
      }
    }
  }
  return { orphaned }
}
