import type { Fill, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { copyFills } from '@open-pencil/scene-graph/copy'
import { imagePaintHashes } from '@open-pencil/scene-graph/images'
import {
  copySources, findCopy, findInstanceAncestor, hasInstanceOverride as hasLayerOverride, instanceMainComponent, resolveCopyPath,
} from '@open-pencil/scene-graph/instances'
import { cloneInstanceOverrideState, deleteInstanceOverride, hasInstanceOverride } from '@open-pencil/scene-graph/instances/overrides'
import { DESIGN_PLUGIN_ID } from './templates.ts'

export const ALT_TEXT_MAX_LENGTH = 250
const TEXT_KEY = 'alt-text'
const DECORATIVE_KEY = 'alt-decorative'
const OVERRIDE_KEY = 'alt-override'
const SOURCE_KEY = 'alt-source'
const INHERITED_FILL_KEY = 'alt-inherited-fill'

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

function instanceDepth(graph: SceneGraph, node: SceneNode) {
  let depth = 0
  for (let owner = enclosingInstance(graph, node); owner; owner = enclosingInstance(graph, owner)) depth++
  return depth
}

export function altTextData(graph: SceneGraph, node: SceneNode, description: Description, { inherited = false } = {}) {
  const pluginData = node.pluginData.filter(({ pluginId, key }) =>
    pluginId !== DESIGN_PLUGIN_ID || (key !== TEXT_KEY && key !== DECORATIVE_KEY && key !== OVERRIDE_KEY))
  const text = description.text?.trim().slice(0, ALT_TEXT_MAX_LENGTH)
  if (text) pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: TEXT_KEY, value: text })
  if (description.decorative) pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: DECORATIVE_KEY, value: '1' })
  if (inherited) return pluginData
  // A clone copies the marker too. Keep the depth of the edit so a deeper copy can ignore it.
  const depth = instanceDepth(graph, node)
  if (depth || node.type === 'INSTANCE') {
    pluginData.push({ pluginId: DESIGN_PLUGIN_ID, key: OVERRIDE_KEY, value: String(depth) })
  }
  return pluginData
}

function hasOverride(node: SceneNode) {
  return read(node, OVERRIDE_KEY) !== undefined
}

function ownsDescription(node: SceneNode, depth: number) {
  // Detaching an enclosing instance can shorten the path of an explicit edit.
  return Number(read(node, OVERRIDE_KEY)) >= depth
}

function samePictures(source: SceneNode, copy: SceneNode) {
  return imagePaintHashes(source.fills).join() === imagePaintHashes(copy.fills).join()
}

function isStoredOverride({ pluginId, key }: SceneNode['pluginData'][number]) {
  return pluginId === DESIGN_PLUGIN_ID &&
    (key.startsWith(TEXT_KEY + '/') || key.startsWith(DECORATIVE_KEY + '/') || key.startsWith(INHERITED_FILL_KEY + '/'))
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

// After import a deep copy can point straight at the innermost component layer.
// Each enclosing instance identifies which occurrence of that layer to follow.
function picturePath(graph: SceneGraph, node: SceneNode) {
  const path: SceneNode[] = []
  let layer = node
  while (layer.parentId) {
    const owner = enclosingInstance(graph, layer)
    if (!owner) break
    const source = Array.from(copySources(graph, layer), id => graph.getNode(id)).find(candidate =>
      candidate?.type === layer.type && candidate.parentId && !enclosingInstance(graph, candidate))
    if (!source) return
    path.unshift(source)
    layer = owner
  }
  return [layer, ...path]
}

// A copy inside another component is itself the source for that component's instances.
export function updateFollowingDescriptions(
  graph: SceneGraph, original: SceneNode, component: SceneNode, edit: { description: Description } | { replacement: Fill[] },
) {
  const replacement = 'replacement' in edit ? edit.replacement : undefined
  const description = 'description' in edit ? edit.description : {}
  const inheritedFills: SceneNode[] = []
  const sources = new Map<SceneNode, SceneNode | undefined>([[original, component]])
  for (const [picture, owner] of sources) {
    if (!owner) continue
    const path = owner === picture ? [] : picturePath(graph, picture)?.map(layer => layer.id)
    if (!path) continue
    const nestedFill = hasLayerOverride(graph, picture.id, 'fills')
    for (const instance of graph.getInstances(owner.id)) {
      const copy = resolveCopyPath(graph, instance, path)
      if (!copy || sources.has(copy)) continue
      if (!replacement && ownsDescription(copy, path.length)) continue
      // Import copies a nested fill override too. Only a separate choice on the outer instance protects it.
      if (hasLayerOverride(graph, copy.id, 'fills')) {
        if (!nestedFill || !samePictures(picture, copy)) continue
        if (hasInstanceOverride(instance.instanceOverrides, instance.id, copy.id, 'fills')) continue
        if (replacement) inheritedFills.push(copy)
      }
      graph.updateNode(copy.id, { pluginData: altTextData(graph, copy, description, { inherited: true }) })
      sources.set(copy, graph.closest(copy.id, layer => layer.type === 'COMPONENT'))
    }
  }
  // The engine protects imported overrides from sync. Compare all copies against the old fills before advancing them.
  if (replacement) for (const copy of inheritedFills) graph.updateNode(copy.id, { fills: copyFills(replacement) })
}

function followsNestedFill(graph: SceneGraph, node: SceneNode, path: SceneNode[]) {
  const source = resolveCopyPath(graph, path[0]!, path.slice(1).map(layer => layer.id))
  return source && hasLayerOverride(graph, source.id, 'fills') && samePictures(source, node)
}

// Export writes nested fill overrides on the outer instance too. Remember which
// ones still follow the nested picture so that import can drop the extra claim.
function keepOverrides(
  graph: SceneGraph, instance: SceneNode, depth: number, node: SceneNode, current: SceneNode['pluginData'],
) {
  const nestedFill = !depth && node.fills.some(fill => fill.type === 'IMAGE') &&
    !hasInstanceOverride(instance.instanceOverrides, instance.id, node.id, 'fills') && hasLayerOverride(graph, node.id, 'fills')
  if (!hasOverride(node) && !nestedFill) return
  const path = picturePath(graph, node)?.slice(depth + 1)
  if (!path?.length) return
  const follows = nestedFill && followsNestedFill(graph, node, path)
  const described = ownsDescription(node, path.length + depth)
  if (!follows && !described) return
  const suffix = '/' + path.map(source => read(source, SOURCE_KEY) ?? markSource(graph, source)).join('/')
  if (follows) current.push({ pluginId: DESIGN_PLUGIN_ID, key: INHERITED_FILL_KEY + suffix, value: '1' })
  if (!described) return
  const { decorative, text } = getAltText(node)
  current.push({ pluginId: DESIGN_PLUGIN_ID, key: (decorative ? DECORATIVE_KEY : TEXT_KEY) + suffix, value: decorative ? '1' : text })
}

// Rebuild paths from the surviving copies. A deletion leaves no copy.
export function keepInstanceAltText(graph: SceneGraph, clipboardRoots?: ReadonlySet<string>) {
  const { detached, duplicates, resolve } = restoreInstanceAltText(graph)
  for (const [id, pluginData] of detached) graph.updateNode(id, { pluginData })
  for (const source of duplicates) markSource(graph, source)
  for (const ids of graph.instanceIndex.values()) for (const id of ids) {
    const instance = graph.getNode(id)!
    const stored = instance.pluginData.filter(isStoredOverride)
    const current: SceneNode['pluginData'] = []
    // A nested instance can become a clipboard root. Its inherited paths must still match its live pictures.
    const depth = instanceDepth(graph, instance)
    if (depth) {
      for (const entry of stored) {
        const [kind, ...path] = entry.key.split('/')
        const copy = resolve(instance, path)
        if (!copy || kind === INHERITED_FILL_KEY || ownsDescription(copy, depth + path.length)) continue
        const { text, decorative } = getAltText(copy)
        if (kind === DECORATIVE_KEY ? decorative : !decorative && text === entry.value) current.push(entry)
      }
    }
    if (!depth || clipboardRoots?.has(id)) {
      for (const { node } of graph.flattenTree(id)) keepOverrides(graph, instance, depth, node, current)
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
      return entry.pluginId === DESIGN_PLUGIN_ID && entry.key === OVERRIDE_KEY && !findInstanceAncestor(graph, node.id)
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

// Undo rebuilds a deleted instance with the same ID and live children but possibly stale autosave paths.
// Only imported instances have paths to read, once per ID as pages load.
const restoredImports = new WeakMap<SceneGraph, Set<string>>()
const restoredClones = new WeakSet<SceneNode>()
export function restoreInstanceAltText(graph: SceneGraph) {
  const loaded = restoredImports.get(graph) ?? new Set<string>()
  restoredImports.set(graph, loaded)
  const { resolve, detached, duplicates } = indexSources(graph)
  let orphaned = detached.size > 0
  const inherited = new Set<string>()
  function restore(instance: SceneNode) {
    const fromFile = instance.source.orderKey !== null
    if (fromFile) {
      if (loaded.has(instance.id)) return
      loaded.add(instance.id)
    } else {
      if (restoredClones.has(instance)) return
      restoredClones.add(instance)
    }
    // An explicit outer edit takes precedence over marks inherited from a nested instance.
    const outer = enclosingInstance(graph, instance)
    if (outer) restore(outer)
    const stored = fromFile ? instance.pluginData.filter(isStoredOverride) : []
    let overrides: SceneNode['instanceOverrides'] | undefined
    for (const { key, value } of stored) {
      const [kind, ...path] = key.split('/')
      const copy = resolve(instance, path)
      if (!copy) { orphaned = true; continue }
      if (kind === INHERITED_FILL_KEY) {
        const layers = picturePath(graph, copy)?.slice(1)
        if (!layers?.length || !followsNestedFill(graph, copy, layers)) continue
        overrides ??= cloneInstanceOverrideState(instance.instanceOverrides)
        deleteInstanceOverride(overrides, instance.id, copy.id, 'fills')
        continue
      }
      // Older files can carry a detached component layer's marker onto the rebuilt child.
      const inheritedMarker = !outer && copy.componentId && detached.has(copy.componentId)
      if (inherited.has(copy.id) || (ownsDescription(copy, instanceDepth(graph, copy)) && !inheritedMarker)) continue
      const description = kind === TEXT_KEY ? { text: value } : { decorative: true }
      const pluginData = altTextData(graph, copy, description, { inherited: !!outer })
      if (outer) inherited.add(copy.id)
      graph.applyImportedStateDuring(() => graph.updateNode(copy.id, { pluginData }))
    }
    if (overrides) graph.applyImportedStateDuring(() => graph.updateNode(instance.id, { instanceOverrides: overrides }))
    for (const [id, fields] of instance.instanceOverrides.descendants) {
      if (!fields.has('fills')) continue
      const copy = graph.getNode(id)
      if (!copy?.componentId || hasOverride(copy) || inherited.has(id)) continue
      const source = graph.getNode(copy.componentId)
      if (source && !samePictures(source, copy)) {
        graph.applyImportedStateDuring(() => graph.updateNode(id, { pluginData: altTextData(graph, copy, {}) }))
      }
    }
  }
  for (const ids of graph.instanceIndex.values()) for (const id of ids) restore(graph.getNode(id)!)
  return { orphaned, detached, duplicates, resolve }
}
