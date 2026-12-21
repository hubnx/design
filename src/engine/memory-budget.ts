import type { SceneGraph } from '@open-pencil/scene-graph'
import { imageSize } from '@open-pencil/scene-graph/images'
import { layerImageHashes } from '@open-pencil/scene-graph/transfer'

const MB = 1024 * 1024
export const MAX_IMPORT_BYTES = 100 * MB
// Phone browsers and CanvasKit's WebAssembly heap can run out well before 2 GB.
export const MEMORY_BUDGET_BYTES = 512 * MB

export class FigTooLargeError extends Error {
  name = 'FigTooLargeError'

  constructor() {
    super(`This file is too large to open in the browser (over ${MAX_IMPORT_BYTES / MB} MB). Split it into smaller files and try again.`)
  }
}

type Picture = { hash: string; name: string; bytes: number; width: number; height: number }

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
      const encoded = graph.images.get(hash)
      if (!encoded) continue
      counted.add(hash)
      const { width, height } = imageSize(encoded) ?? { width: 0, height: 0 }
      const bytes = encoded.byteLength + width * height * 4
      totalBytes += bytes
      largestImages.push({ hash, name: node.name, bytes, width, height })
      largestImages.sort((a, b) => b.bytes - a.bytes)
      if (largestImages.length > 5) largestImages.pop()
    }
  }
  totalBytes += nodeCount * 1024
  const ratio = totalBytes / budget
  return { totalBytes, ratio, level: memoryLevel(ratio), nodeCount, imageCount: counted.size, largestImages }
}
