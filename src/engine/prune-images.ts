import type { SceneGraph } from '@open-pencil/scene-graph'
import { layerDependencies } from '@open-pencil/scene-graph/transfer'

// The pictures an opened file arrived with. The engine writes back records it can't read, and any of them can use one
// of these in Figma, even one that a layer here shows too, so none is ever cut.
const arrived = new WeakMap<SceneGraph, Set<string>>()

export function keepArrivedPictures(graph: SceneGraph) {
  arrived.set(graph, new Set(graph.images.keys()))
}

// The engine writes every stored picture, so replaced and undone ones are cut from the written file.
export function dropUnusedPictures(graph: SceneGraph, fig: Uint8Array): Uint8Array {
  try {
    const shown = layerDependencies(graph, [...graph.nodes.values()]).images
    const kept = arrived.get(graph)
    const cut = new Set([...graph.images.keys()].filter(hash => !shown.has(hash) && !kept?.has(hash)).map(hash => `images/${hash}`))
    return cut.size ? withoutEntries(fig, name => cut.has(name)) : fig
  } catch (error) {
    // A picture too many is better than a design that can't be saved.
    console.error('design.pictures.drop_failed', error)
    return fig
  }
}

// ZIP: the files, a directory naming where each starts, then a 22-byte end record (no comment or ZIP64 here).
function withoutEntries(zip: Uint8Array, dropped: (name: string) => boolean) {
  const end = zip.slice(-22)
  const tail = new DataView(end.buffer)
  if (tail.getUint32(0, true) !== 0x06054b50) throw new Error('Unexpected .fig archive')
  const directory = tail.getUint32(16, true)
  const entries = []
  for (let at = directory; at < zip.length - end.length;) {
    const view = new DataView(zip.buffer, zip.byteOffset + at)
    const nameLength = view.getUint16(28, true)
    const length = 46 + nameLength + view.getUint16(30, true) + view.getUint16(32, true)
    const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength))
    entries.push({ name, start: view.getUint32(42, true), record: zip.slice(at, at + length) })
    at += length
  }
  entries.sort((a, b) => a.start - b.start)
  const files: Uint8Array[] = []
  const records: Uint8Array[] = []
  let offset = 0
  entries.forEach(({ name, start, record }, index) => {
    if (dropped(name)) return
    const file = zip.subarray(start, entries[index + 1]?.start ?? directory)
    new DataView(record.buffer).setUint32(42, offset, true)
    files.push(file)
    records.push(record)
    offset += file.length
  })
  const size = records.reduce((sum, record) => sum + record.length, 0)
  tail.setUint16(8, records.length, true)
  tail.setUint16(10, records.length, true)
  tail.setUint32(12, size, true)
  tail.setUint32(16, offset, true)
  const result = new Uint8Array(offset + size + end.length)
  let at = 0
  for (const part of [...files, ...records, end]) {
    result.set(part, at)
    at += part.length
  }
  return result
}
