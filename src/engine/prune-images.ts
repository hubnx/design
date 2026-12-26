import { parseFigFile, populateAllFigPages } from '@open-pencil/core/io/formats/fig'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { computeImageHash } from '@open-pencil/scene-graph/images'
import { layerDependencies } from '@open-pencil/scene-graph/transfer'
import { keepInstanceAltText, restoreInstanceAltText } from './alt-text.ts'

// For each opened file: the pictures it came with, and those of them that came from another program. The engine writes
// back records it can't read, and any of them can use one of those in Figma, so none of those is ever cut.
const opened = new WeakMap<SceneGraph, { came: Set<string>; outside: Set<string> }>()

// Stands with each other picture in a file we write, in the ZIP entry's file attributes: whoever reads the file passes over
// them, their one byte with a meaning being zero, and a program that writes the file anew leaves them out.
const OURS = 0x48584400

/** Notes which pictures of an opened file may be cut once nothing uses them: those the file says are ours. */
export function keepArrivedPictures(graph: SceneGraph, file: Uint8Array) {
  const came = new Set(graph.images.keys())
  const outside = new Set(came)
  try { for (const { picture, ours } of readArchive(file).entries) if (ours) outside.delete(picture) }
  catch (error) { console.warn('design.pictures.archive_unread', error) } // so they all stay
  opened.set(graph, { came, outside })
}

/**
 * Writes a .fig, then cuts from it the pictures nothing in it uses: the engine writes every stored one, replaced and
 * undone ones too. A file `toShare` would pass on what a person has replaced, so its own layers are read back to say what
 * they show, and where that fails it throws. A design saved here, far more often, keeps a picture too many instead.
 */
export async function withoutUnusedPictures<T extends { data: unknown }>(
  graph: SceneGraph, write: (options: { retry: boolean }) => Promise<T>, toShare = false,
): Promise<T> {
  async function writeStable(options: { retry: boolean }): Promise<T> {
    keepInstanceAltText(graph)
    // A replacement can finish between preparing the descriptions and writing the layers.
    // A shared file also has a preview that can show any intervening edit.
    let changed = false
    const change = () => { changed = true }
    const stop = toShare
      ? graph.observeNodeChanges({ before: change, created: change, previewed: change })
      : graph.onNodeEvents({ updated: (_, fields) => {
        if (graph.instanceIndex.size && (fields.fills || fields.pluginData)) change()
      } })
    try {
      const file = await write(options)
      if (!changed) return file
    } finally { stop() }
    if (options.retry) throw new Error('The design changed again while saving. Try again.')
    return writeStable({ retry: true })
  }
  const seen = toShare ? undefined : watchPictures(graph)
  try {
    let file = await writeStable({ retry: false })
    if (!graph.images.size && !toShare) return file
    try {
      let zip = file.data as Uint8Array
      let archive = readArchive(zip)
      let shared = toShare && await picturesShownIn(zip)
      // A deletion on an unloaded page can leave a description without a layer.
      if (shared === null) {
        populateAllFigPages(graph)
        file = await writeStable({ retry: true })
        zip = file.data as Uint8Array
        archive = readArchive(zip)
        shared = await picturesShownIn(zip)
        if (!shared) throw new Error('The design still contains descriptions of deleted pictures.')
      }
      if (!graph.images.size) return file
      const written = new Set(archive.entries.map(({ picture }) => picture))
      // The engine writes a picture that has another name in the design, as in older files, under its content's hash.
      const inFile = (hashes: Iterable<string>) => new Set([...hashes].map(hash => {
        const data = graph.images.get(hash)
        return data && !written.has(hash) ? computeImageHash(data) : hash
      }))
      const theirs = inFile(opened.get(graph)?.outside ?? [])
      // Marked where they stand and before anything is cut, so a file given back whole says it too.
      for (const { picture, at } of archive.entries) if (picture && !theirs.has(picture)) view(zip).setUint32(at + 38, OURS, true)
      const shown = shared || inFile(seen!.pictures())
      return { ...file, data: onlyWith(zip, archive, picture => theirs.has(picture) || shown.has(picture)) }
    } catch (error) {
      if (toShare) throw error
      console.error('design.pictures.drop_failed', error)
      return file
    }
  } finally { seen?.stop() }
}

/** What the layers of a written file show, whatever has become of the design since. */
async function picturesShownIn(zip: Uint8Array) {
  const graph = await parseFigFile(zip.slice().buffer as ArrayBuffer, { populate: 'all' })
  if (restoreInstanceAltText(graph).orphaned) return null
  return new Set(layerDependencies(graph, [...graph.nodes.values()]).images)
}

/**
 * The engine reads the design at some moment of the writing, and people edit on meanwhile: this counts every picture that
 * any layer shows at any moment of it.
 */
function watchPictures(graph: SceneGraph) {
  const { came, outside } = opened.get(graph) ?? {}
  const unused = new Set([...graph.images.keys()].filter(hash => !outside?.has(hash)))
  function keep(pictures: Iterable<string>, event: string, error: unknown) {
    for (const hash of [...pictures]) unused.delete(hash)
    console.error(event, error)
  }
  function use(layers: Iterable<SceneNode>) {
    if (!unused.size) return
    try { for (const hash of layerDependencies(graph, [...layers]).images) unused.delete(hash) }
    catch (error) { keep(unused, 'design.pictures.drop_failed', error) }
  }
  const useLayer = (id: string) => { const layer = graph.getNode(id); if (layer) use([layer]) }
  use(graph.nodes.values())
  const stop = graph.onNodeEvents({ created: layer => use([layer]), updated: useLayer, previewUpdated: useLayer })
  return {
    stop,
    pictures() {
      // A page not loaded yet can show a picture that no layer in the graph does, so look again with every page.
      if ([...unused].some(hash => came?.has(hash))) {
        try {
          populateAllFigPages(graph)
          use(graph.nodes.values())
        } catch (error) { keep(came!, 'design.pictures.pages_failed', error) }
      }
      return [...graph.images.keys()].filter(hash => !unused.has(hash))
    },
  }
}

const view = ({ buffer, byteOffset, byteLength }: Uint8Array) => new DataView(buffer, byteOffset, byteLength)

// ZIP: the files, a directory naming where each starts, then a 22-byte end record (no comment or ZIP64 there).
function readArchive(zip: Uint8Array) {
  const end = zip.slice(-22)
  if (view(end).getUint32(0, true) !== 0x06054b50) throw new Error('Unexpected .fig archive')
  const directory = view(end).getUint32(16, true)
  const entries = []
  for (let at = directory; at < zip.length - end.length;) {
    const [name, extra, comment] = [28, 30, 32].map(field => view(zip).getUint16(at + field, true)) as [number, number, number]
    const path = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + name))
    entries.push({
      at, length: 46 + name + extra + comment, start: view(zip).getUint32(at + 42, true),
      picture: path.startsWith('images/') ? path.slice(7) : '', ours: view(zip).getUint32(at + 38, true) === OURS,
    })
    at += 46 + name + extra + comment
  }
  // A larger archive keeps its real numbers elsewhere (ZIP64): written anew from none of its files, it would be empty.
  if (entries.length !== view(end).getUint16(10, true)) throw new Error('Unexpected .fig archive')
  return { end, directory, entries: entries.sort((a, b) => a.start - b.start) }
}

/** The archive without the pictures that aren't wanted. */
function onlyWith(zip: Uint8Array, { end, directory, entries }: ReturnType<typeof readArchive>, wanted: (picture: string) => boolean) {
  const files: Uint8Array[] = []
  const records: Uint8Array[] = []
  let [offset, size] = [0, 0]
  entries.forEach(({ picture, start, at, length }, index) => {
    if (picture && !wanted(picture)) return
    const file = zip.subarray(start, entries[index + 1]?.start ?? directory)
    const record = zip.slice(at, at + length)
    view(record).setUint32(42, offset, true)
    files.push(file)
    records.push(record)
    offset += file.length
    size += length
  })
  const tail = view(end)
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
