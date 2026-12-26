import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { imagePaintHashes } from '@open-pencil/scene-graph/images'
import { copySources, findCopy, findInstanceAncestor, instanceMainComponent } from '@open-pencil/scene-graph/instances'
import { DESIGN_PLUGIN_ID } from './templates.ts'

export const ALT_TEXT_MAX_LENGTH = 250
const TEXT_KEY = 'alt-text'
const DECORATIVE_KEY = 'alt-decorative'
const OVERRIDE_KEY = 'alt-override'
const SOURCE_KEY = 'alt-source'

function read(node: SceneNode, key: string) {
  return node.pluginData.find(entry => entry.pluginId === DESIGN_PLUGIN_ID && entry.key === key)?.value
}

export function getAltText(node: SceneNode) {
  return { text: read(node, TEXT_KEY)?.trim() ?? '', decorative: read(node, DECORATIVE_KEY) === '1' }
}

export type Description = { text?: string; decorative?: boolean }

function enclosingInstance(graph: SceneGraph, node: SceneNode) {
  return node.parentId ? findInstanceAncestor(graph, node.parentId) : undefined
}

export function altTextData(graph: SceneGraph, node: SceneNode, description: Description) {
  const pluginData = node.pluginData.filter(({ pluginId, key }) =>
    pluginId !== DESIGN_PLUGIN_ID || (key !== TEXT_KEY && key !== DECORATIVE_KEY && key !== OVERRIDE_KEY))
  const text = description.text?.trim().slice(0, ALT_TEXT_MAX_LENGTH)
  if (text) pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: TEXT_KEY, value: text })
  if (description.decorative) pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: DECORATIVE_KEY, value: '1' })
  // The clipboard carries the children too. Distinguish an explicit edit (even a clear) from a mark copied from the original.
  if (enclosingInstance(graph, node)) {
    pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: OVERRIDE_KEY, value: '1' })
  }
  return pluginData
}

function hasOverride(node: SceneNode) {
  return read(node, OVERRIDE_KEY) !== undefined
}

function isStoredOverride({ pluginId, key }: SceneNode['pluginData'][number]) {
  return pluginId === DESIGN_PLUGIN_ID && (key.startsWith(TEXT_KEY + '/') || key.startsWith(DECORATIVE_KEY + '/'))
}

// Paste and .fig export can each renumber the layers. Keep a path segment on the
// component layer itself so it travels with the source even through both changes.
function markSource(graph: SceneGraph, source: SceneNode) {
  const value = crypto.randomUUID()
  const pluginData = source.pluginData.filter(entry => entry.pluginId !== DESIGN_PLUGIN_ID || entry.key !== SOURCE_KEY)
  pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: SOURCE_KEY, value })
  graph.updateNode(source.id, { pluginData })
  return value
}

// A .fig rebuilds instance children from their component. Only the outer instance has its own plugin data.
function overrideEntry(graph: SceneGraph, node: SceneNode) {
  const path: string[] = []
  let layer = node
  while (layer.parentId) {
    const owner = enclosingInstance(graph, layer)
    if (!owner) break
    const source = Array.from(copySources(graph, layer), id => graph.getNode(id)).find(candidate =>
      candidate?.type === layer.type && candidate.parentId && !enclosingInstance(graph, candidate))
    if (!source) return
    path.unshift(read(source, SOURCE_KEY) ?? markSource(graph, source))
    layer = owner
  }
  if (!path.length) return
  const suffix = '/' + path.join('/')
  const { decorative, text } = getAltText(node)
  return { pluginId: DESIGN_PLUGIN_ID, key: (decorative ? DECORATIVE_KEY : TEXT_KEY) + suffix, value: decorative ? '1' : text }
}

// Rebuild paths from the surviving copies. A deletion leaves no copy.
export function keepInstanceAltText(graph: SceneGraph) {
  const { detached, duplicates } = restoreInstanceAltText(graph)
  for (const [id, pluginData] of detached) graph.updateNode(id, { pluginData })
  for (const source of duplicates) markSource(graph, source)
  for (const ids of graph.instanceIndex.values()) for (const id of ids) {
    const instance = graph.getNode(id)!
    if (enclosingInstance(graph, instance)) continue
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

function indexSources(graph: SceneGraph) {
  const sources = new Map<string, Map<string, string>>()
  const detached = new Map<string, SceneNode['pluginData']>()
  const duplicates: SceneNode[] = []
  for (const node of graph.nodes.values()) {
    if (!node.pluginData.length) continue
    // Detach leaves paths on the frame and override markers on its pictures. Keep the descriptions themselves.
    function leftByDetach(entry: SceneNode['pluginData'][number]) {
      if (isStoredOverride(entry)) return node.type !== 'INSTANCE'
      return entry.pluginId === DESIGN_PLUGIN_ID && entry.key === OVERRIDE_KEY && !enclosingInstance(graph, node)
    }
    if (node.pluginData.some(leftByDetach)) detached.set(node.id, node.pluginData.filter(entry => !leftByDetach(entry)))
    const key = read(node, SOURCE_KEY)
    if (!key || !node.parentId) continue
    const owner = graph.closest(node.parentId, layer => layer.type === 'COMPONENT' || layer.type === 'INSTANCE')
    if (owner?.type !== 'COMPONENT') continue
    // Two pasted components can share marks. Two layers within one component cannot.
    const ids = sources.get(owner.id) ?? new Map<string, string>()
    if (ids.has(key)) duplicates.push(node)
    else ids.set(key, node.id)
    sources.set(owner.id, ids)
  }

  function resolve(instance: SceneNode, path: string[]) {
    let copy: SceneNode | undefined = instance
    for (const key of path) {
      const component = instanceMainComponent(graph, copy)
      // Earlier files store the component layer ID directly.
      const id = component && sources.get(component.id)?.get(key)
      copy = findCopy(graph, copy, id ?? key)
      if (!copy) return
    }
    return copy
  }
  return { resolve, detached, duplicates }
}

// Pages after the first load on demand. Returning to a page must leave edits alone.
const restored = new WeakSet<SceneNode>()
export function restoreInstanceAltText(graph: SceneGraph) {
  const { resolve, detached, duplicates } = indexSources(graph)
  let orphaned = detached.size > 0
  function restore(instance: SceneNode) {
    if (restored.has(instance)) return
    restored.add(instance)
    // An explicit outer edit takes precedence over marks inherited from a nested instance.
    const outer = enclosingInstance(graph, instance)
    if (outer) restore(outer)
    // A local clone has no saved order key. It copies the live children, so its last autosave paths can predate Undo.
    const stored = instance.source.orderKey === null ? [] : instance.pluginData.filter(isStoredOverride)
    for (const { key, value } of stored) {
      const [kind, ...path] = key.split('/')
      const copy = resolve(instance, path)
      if (!copy) { orphaned = true; continue }
      // Older files can carry a detached component layer's marker onto the rebuilt child.
      const inheritedMarker = !outer && copy.componentId && detached.has(copy.componentId)
      if (hasOverride(copy) && !inheritedMarker) continue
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
  for (const ids of graph.instanceIndex.values()) for (const id of ids) restore(graph.getNode(id)!)
  return { orphaned, detached, duplicates }
}
