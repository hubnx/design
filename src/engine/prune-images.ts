import { populateAllFigPages } from '@open-pencil/core/io/formats/fig'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { layerDependencies } from '@open-pencil/scene-graph/transfer'

// For each opened file: the pictures it came with, and those of them that came from another program's file. The engine
// writes back records it can't read, and any of them can use one of those in Figma, so none of those is ever cut.
const opened = new WeakMap<SceneGraph, { came: Set<string>; outside: Set<string> }>()

export function keepArrivedPictures(graph: SceneGraph, outside: Iterable<string> = graph.images.keys()) {
  opened.set(graph, { came: new Set(graph.images.keys()), outside: new Set(outside) })
}

/** What to keep with a saved design, so that opening it again protects the same pictures and no others. */
export const outsidePictures = (graph: SceneGraph) => [...opened.get(graph)?.outside ?? []]

/**
 * Writes a .fig, then cuts from it the pictures nothing in the design uses: the engine writes every stored one, replaced
 * and undone ones too. The engine reads the design at some moment of the writing, and people edit on meanwhile, so a
 * picture that any layer showed at any moment of it stays.
 */
export async function withoutUnusedPictures<T extends { data: unknown }>(graph: SceneGraph, write: () => Promise<T>): Promise<T> {
  const { came, outside } = opened.get(graph) ?? {}
  const unused = new Set([...graph.images.keys()].filter(hash => !outside?.has(hash)))
  // A picture too many is better than a design that can't be saved.
  const keepAll = (error: unknown) => {
    unused.clear()
    console.error('design.pictures.drop_failed', error)
  }
  function use(layers: Iterable<SceneNode>) {
    if (!unused.size) return
    try { for (const hash of layerDependencies(graph, [...layers]).images) unused.delete(hash) } catch (error) { keepAll(error) }
  }
  const useLayer = (id: string) => { const layer = graph.getNode(id); if (layer) use([layer]) }
  use(graph.nodes.values())
  const stop = graph.onNodeEvents({ created: layer => use([layer]), updated: useLayer, previewUpdated: useLayer })
  try {
    const file = await write()
    // A page not loaded yet can show a picture that no layer in the graph does, so look again with every page.
    if ([...unused].some(hash => came?.has(hash))) {
      try {
        populateAllFigPages(graph)
        use(graph.nodes.values())
      } catch (error) {
        for (const hash of came!) unused.delete(hash)
        console.error('design.pictures.pages_failed', error)
      }
    }
    if (!unused.size) return file
    try { return { ...file, data: withoutEntries(file.data as Uint8Array, name => name.startsWith('images/') && unused.has(name.slice(7))) } }
    catch (error) { keepAll(error); return file }
  } finally { stop() }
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
