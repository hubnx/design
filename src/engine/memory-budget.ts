import { isFigPagePending } from '@open-pencil/core/io/formats/fig'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { imageSize } from '@open-pencil/scene-graph/images'
import { layerImageHashes } from '@open-pencil/scene-graph/transfer'

// Phone browsers and CanvasKit's WebAssembly heap can run out well before 2 GB.
export const MEMORY_BUDGET_BYTES = 512 * 1024 * 1024
const NODE_BYTES = 1024
const ROW_LIMIT = 5

type Picture = { hash: string; name: string; bytes: number; width: number; height: number }

function pictureMemory(graph: SceneGraph, hash: string) {
  const encoded = graph.images.get(hash)
  if (!encoded) return
  const { width, height } = imageSize(encoded) ?? { width: 0, height: 0 }
  return { width, height, bytes: encoded.byteLength + width * height * 4 }
}

function keepLargest<T extends { bytes: number }>(rows: T[], row: T) {
  // Stable sort keeps the first five encountered when sizes tie.
  if (rows.length === ROW_LIMIT && row.bytes <= rows.at(-1)!.bytes) return
  rows.push(row)
  rows.sort((a, b) => b.bytes - a.bytes)
  if (rows.length > ROW_LIMIT) rows.pop()
}

function memoryLevel(ratio: number) {
  if (ratio >= 1) return 'full'
  if (ratio >= 0.85) return 'high'
  if (ratio >= 0.6) return 'warn'
  return 'ok'
}

export function measureDocumentMemory(graph: SceneGraph, budget = MEMORY_BUDGET_BYTES) {
  const counted = new Set<string>()
  const largestImages: Picture[] = []
  let nodeCount = 0
  let totalBytes = 0

  // Walk live layers since the image store can also hold pictures needed only by Undo.
  for (const node of graph.getAllNodes()) {
    nodeCount++
    for (const hash of layerImageHashes(node)) {
      if (counted.has(hash)) continue
      const picture = pictureMemory(graph, hash)
      if (!picture) continue
      counted.add(hash)
      totalBytes += picture.bytes
      keepLargest(largestImages, { hash, name: node.name, ...picture })
    }
  }
  totalBytes += nodeCount * NODE_BYTES
  const ratio = totalBytes / budget
  return { totalBytes, ratio, level: memoryLevel(ratio), nodeCount, imageCount: counted.size, largestImages }
}

type LayerMemory = Pick<SceneNode, 'id' | 'name' | 'type'> & {
  pageName: string
  parentName: string
  bytes: number
  nodeCount: number
}

function branch(node: SceneNode) {
  return { node, next: 0, nodeCount: 1, bytes: NODE_BYTES, hashes: new Set<string>() }
}

type Branch = ReturnType<typeof branch>

function merge(parent: Branch, child: Branch, sizes: Map<string, number>) {
  parent.nodeCount += child.nodeCount
  parent.bytes += child.bytes
  // The child's row is already numeric. Pass its set up the tree if that saves a larger copy.
  if (parent.hashes.size < child.hashes.size) {
    [parent.hashes, child.hashes] = [child.hashes, parent.hashes]
  }
  for (const hash of child.hashes) {
    if (parent.hashes.has(hash)) parent.bytes -= sizes.get(hash)!
    else parent.hashes.add(hash)
  }
}

function* rankLayers(graph: SceneGraph) {
  const sizes = new Map<string, number>()
  const rows: LayerMemory[] = []
  let steps = 0
  for (const page of graph.getPages()) {
    // An instance can materialise its master on a page that hasn't itself loaded.
    if (!page.childIds.length || isFigPagePending(graph, page.id)) continue
    const stack = [branch(page)]
    while (stack.length) {
      if (++steps % 1024 === 0) yield
      const current = stack[stack.length - 1]!
      const { node } = current
      // Only materialised children, including hidden ones. Never resolve a component or load a page.
      if (current.next < node.childIds.length) {
        const child = graph.getNode(node.childIds[current.next++]!)
        if (child && !child.internalOnly) stack.push(branch(child))
        continue
      }
      stack.pop()
      const parent = stack[stack.length - 1]
      if (!parent) break
      for (const hash of layerImageHashes(node)) {
        if (current.hashes.has(hash)) continue
        if (!sizes.has(hash)) sizes.set(hash, pictureMemory(graph, hash)?.bytes ?? 0)
        current.bytes += sizes.get(hash)!
        current.hashes.add(hash)
      }
      const { id, name, type } = node
      keepLargest(rows, { id, name, type, pageName: page.name, parentName: parent.node.name,
        bytes: current.bytes, nodeCount: current.nodeCount })
      if (parent.node !== page) merge(parent, current, sizes)
    }
  }
  return rows
}

// The dialog can yield between batches so even a very large ranking can be dismissed.
async function interruptible(scan: ReturnType<typeof rankLayers>, signal: AbortSignal) {
  let start = performance.now()
  while (!signal.aborted) {
    const result = scan.next()
    if (result.done) return result.value
    if (performance.now() - start < 12) continue
    await new Promise(resolve => setTimeout(resolve, 0))
    start = performance.now()
  }
  return []
}

export function measureLayerMemory(graph: SceneGraph): LayerMemory[]
export function measureLayerMemory(graph: SceneGraph, signal: AbortSignal): Promise<LayerMemory[]>
export function measureLayerMemory(graph: SceneGraph, signal?: AbortSignal) {
  const scan = rankLayers(graph)
  if (signal) return interruptible(scan, signal)
  let result = scan.next()
  while (!result.done) result = scan.next()
  return result.value
}
