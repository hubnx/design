import { populateAllFigPages } from '@open-pencil/core/io/formats/fig'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { computeImageHash } from '@open-pencil/scene-graph/images'
import { layerDependencies } from '@open-pencil/scene-graph/transfer'

// For each opened file: the pictures it came with, and those of them that came from another program. The engine writes
// back records it can't read, and any of them can use one of those in Figma, so none of those is ever cut.
const opened = new WeakMap<SceneGraph, { came: Set<string>; outside: Set<string> }>()

// Stands with each other picture in a file we write, as its ZIP entry's comment: whoever reads the file passes over it,
// and a program that writes the file anew leaves it out.
const OURS = 'hubnx Design'

/** Notes which pictures of an opened file may be cut once nothing uses them: those the file says are ours. */
export function keepArrivedPictures(graph: SceneGraph, file: Uint8Array) {
  const came = new Set(graph.images.keys())
  const outside = new Set(came)
  try { for (const { picture, ours } of readArchive(file).entries) if (ours) outside.delete(picture) }
  catch (error) { console.warn('design.pictures.archive_unread', error) } // so they all stay
  opened.set(graph, { came, outside })
}

/**
 * Writes a .fig, then cuts from it the pictures nothing in the design uses: the engine writes every stored one, replaced
 * and undone ones too. The engine reads the design at some moment of the writing, and people edit on meanwhile, so a
 * picture that any layer showed at any moment of it stays.
 *
 * Where it can't tell which are used, a design saved here keeps a picture too many. A file `toShare` would pass on what
 * a person has replaced, so there it throws.
 */
export async function withoutUnusedPictures<T extends { data: unknown }>(graph: SceneGraph, write: () => Promise<T>, toShare = false): Promise<T> {
  const { came, outside } = opened.get(graph) ?? {}
  const unused = new Set([...graph.images.keys()].filter(hash => !outside?.has(hash)))
  let unsure: { error: unknown } | undefined
  function keep(pictures: Iterable<string>, event: string, error: unknown) {
    for (const hash of [...pictures]) unused.delete(hash)
    console.error(event, error)
    unsure = { error }
  }
  function use(layers: Iterable<SceneNode>) {
    if (!unused.size) return
    try { for (const hash of layerDependencies(graph, [...layers]).images) unused.delete(hash) }
    catch (error) { keep(unused, 'design.pictures.drop_failed', error) }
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
      } catch (error) { keep(came!, 'design.pictures.pages_failed', error) }
    }
    if (!graph.images.size) return file
    let data: unknown = file.data
    try { data = withPictures(file.data as Uint8Array, graph.images, unused, outside) }
    catch (error) { keep(unused, 'design.pictures.drop_failed', error) }
    if (toShare && unsure) throw unsure.error
    return { ...file, data }
  } finally { stop() }
}

// ZIP: the files, a directory naming where each starts, then a 22-byte end record (no comment or ZIP64 there).
function readArchive(zip: Uint8Array) {
  const end = zip.slice(-22)
  const tail = new DataView(end.buffer)
  if (tail.getUint32(0, true) !== 0x06054b50) throw new Error('Unexpected .fig archive')
  const directory = tail.getUint32(16, true)
  const entries = []
  for (let at = directory; at < zip.length - end.length;) {
    const view = new DataView(zip.buffer, zip.byteOffset + at)
    const [name, extra, comment] = [28, 30, 32].map(field => view.getUint16(field, true)) as [number, number, number]
    const text = (start: number, length: number) => new TextDecoder().decode(zip.subarray(at + start, at + start + length))
    const path = text(46, name)
    const length = 46 + name + extra
    entries.push({
      picture: path.startsWith('images/') ? path.slice(7) : '', ours: text(length, comment) === OURS,
      start: view.getUint32(42, true), record: zip.slice(at, at + length),
    })
    at += length + comment
  }
  // A larger archive keeps its real numbers elsewhere (ZIP64): written anew from none of its files, it would be empty.
  if (entries.length !== tail.getUint16(10, true)) throw new Error('Unexpected .fig archive')
  return { end, tail, directory, entries: entries.sort((a, b) => a.start - b.start) }
}

/** The archive without its unused pictures, each of the others marked as ours unless it came from another program. */
function withPictures(zip: Uint8Array, images: ReadonlyMap<string, Uint8Array>, unused: ReadonlySet<string>, outside: ReadonlySet<string> = new Set()) {
  const { end, tail, directory, entries } = readArchive(zip)
  // The engine writes a picture that has another name in the design, as in older files, under its content's hash, and
  // two with the same content once.
  const written = new Set(entries.map(({ picture }) => picture))
  const inFile = (wanted: (hash: string) => boolean) =>
    new Set([...images].filter(([hash]) => wanted(hash)).map(([hash, data]) => written.has(hash) ? hash : computeImageHash(data)))
  const kept = inFile(hash => !unused.has(hash))
  const cut = inFile(hash => unused.has(hash))
  const theirs = inFile(hash => outside.has(hash))
  const mark = new TextEncoder().encode(OURS)
  const files: Uint8Array[] = []
  const records: Uint8Array[] = []
  let offset = 0
  entries.forEach(({ picture, start, record }, index) => {
    if (cut.has(picture) && !kept.has(picture)) return
    const file = zip.subarray(start, entries[index + 1]?.start ?? directory)
    const comment = picture && !theirs.has(picture) ? mark : new Uint8Array()
    const view = new DataView(record.buffer)
    view.setUint16(32, comment.length, true)
    view.setUint32(42, offset, true)
    files.push(file)
    records.push(record, comment)
    offset += file.length
  })
  const size = records.reduce((sum, record) => sum + record.length, 0)
  tail.setUint16(8, files.length, true)
  tail.setUint16(10, files.length, true)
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
