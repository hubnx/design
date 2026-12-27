// Rule: a picture no layer shows stays out of a .fig, while the open document keeps it for Undo.
import type { Editor } from '@open-pencil/core'
import { exportFigFile, isFigPagePending, parseFigFile, populateFigPage } from '@open-pencil/core/io/formats/fig'
import { headlessRenderer } from '@open-pencil/core/io/formats/raster'
import { stillFramePaint } from '@open-pencil/scene-graph/paints'
import { expect, onTestFinished, test, vi } from 'vitest'
import { createAutosaveController } from '../storage/autosave.ts'
import { createBrowserStore, type BrowserStore } from '../storage/browser-store.ts'
import { createStubIndexedDB } from '../storage/stub-idb.ts'
import { openFigBytes, serializeDocument } from './document-io.ts'
import { exportDesign } from './export.ts'
import { createDesignEditor } from './index.ts'
import { withoutUnusedPictures } from './prune-images.ts'

const picture = (id: number) => new Uint8Array([137, 80, 78, 71, id])

async function picturesIn(bytes: Uint8Array) {
  return [...(await parseFigFile(bytes.slice().buffer, { populate: 'all' })).images.keys()].sort()
}

const writers = [
  ['saved', serializeDocument],
  ['downloaded', async (editor: Editor) =>
    (await exportDesign(editor, { format: 'fig', scope: 'document' })).data as Uint8Array],
] as const

test.each(writers)('a replaced picture is left out of the %s .fig and Undo brings it back', async (_, write) => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const old = editor.storeImage(picture(1))
  const layer = graph.createNode('RECTANGLE', page.id, { fills: [stillFramePaint(old)] })
  const second = editor.graph.createNode('CANVAS', graph.rootId, { name: 'Second' })
  const elsewhere = editor.storeImage(picture(2))
  graph.createNode('RECTANGLE', second.id, { fills: [stillFramePaint(elsewhere)] })
  const next = editor.storeImage(picture(3))
  editor.updateNodeWithUndo(layer.id, { fills: [stillFramePaint(next)] }, 'Replace picture')

  const bytes = await write(editor)
  expect(await picturesIn(bytes)).toEqual([elsewhere, next].sort())
  expect((await parseFigFile(bytes.slice().buffer, { populate: 'all' })).getPages()).toHaveLength(2)
  expect(graph.images.size).toBe(3)
  editor.undoAction()
  expect(graph.getNode(layer.id)?.fills[0]?.imageHash).toBe(old)
  expect(await picturesIn(await write(editor))).toEqual([elsewhere, old].sort())
})

// The engine copies the list of pictures right after it has written the layers, and compresses the file after that.
function onceLayersAreWritten({ images }: Editor['graph'], run: () => void) {
  const iterate = images[Symbol.iterator].bind(images)
  images[Symbol.iterator] = () => {
    images[Symbol.iterator] = iterate
    run()
    return iterate()
  }
}

// A download whose design changes meanwhile is written again, so it is of the moment after.
test.each([[...writers[0], 1], [...writers[1], 0]] as const)('Undo while the %s .fig is being written leaves the picture with the layer that is in it', async (_, write, inIt) => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const layer = editor.recordEdit({ label: 'Add picture', selection: 'restore' }, () =>
    graph.createNode('RECTANGLE', page.id, { fills: [stillFramePaint(editor.storeImage(picture(1)))] }).id)
  onceLayersAreWritten(graph, () => editor.undoAction())
  const during = await write(editor)
  expect(graph.getNode(layer)).toBeUndefined()
  expect(await picturesIn(during)).toHaveLength(inIt)
  expect(await picturesIn(await write(editor))).toHaveLength(0)
  // Shown neither when the writing starts nor when it ends, but in between.
  onceLayersAreWritten(graph, () => editor.undoAction())
  const writing = write(editor)
  editor.redoAction()
  expect(await picturesIn(await writing)).toHaveLength(inIt)
  expect(await picturesIn(await write(editor))).toHaveLength(0)
})

test.each([['saved as a file', (editor: Editor) => serializeDocument(editor, true)], writers[1]] as const)('a replaced picture that Undo and Redo show again for a moment isn’t in a design %s meanwhile', async (_, write) => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const layer = graph.createNode('RECTANGLE', page.id, { fills: [stillFramePaint(editor.storeImage(picture(1)))] })
  const next = editor.storeImage(picture(2))
  editor.updateNodeWithUndo(layer.id, { fills: [stillFramePaint(next)] }, 'Replace picture')
  onceLayersAreWritten(graph, () => { editor.undoAction(); editor.redoAction() })
  expect(await picturesIn(await write(editor))).toEqual([next])
})

test('Save as file refuses a second change while rewriting a shared design', async () => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const layer = graph.createNode('RECTANGLE', page.id, { fills: [stillFramePaint(editor.storeImage(picture(1)))] })
  let writes = 0
  const writing = withoutUnusedPictures(graph, async () => {
    const file = exportFigFile(graph)
    const hash = editor.storeImage(picture(++writes + 1))
    editor.updateNodeWithUndo(layer.id, { fills: [stillFramePaint(hash)] }, 'Replace picture')
    return { data: await file }
  }, true)
  await expect(writing).rejects.toThrow('design changed')
  expect(writes).toBe(2)
})

// A picture no layer shows stands for one that only a record the engine can't read uses.
test('every picture a file arrived with stays in it, and one added and removed since goes', async () => {
  const source = createDesignEditor()
  onTestFinished(() => source.editor.dispose())
  const [both, first, second, unread] = [1, 2, 3, 4].map(id => source.editor.storeImage(picture(id)))
  const arrived = [both!, first!, second!, unread!].sort()
  const other = source.graph.createNode('CANVAS', source.graph.rootId, { name: 'Second' })
  source.graph.createNode('RECTANGLE', source.page.id, { name: 'One', fills: [both, first].map(hash => stillFramePaint(hash!)) })
  source.graph.createNode('RECTANGLE', other.id, { name: 'Two', fills: [both, second].map(hash => stillFramePaint(hash!)) })

  const { editor } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  await openFigBytes(editor, await exportFigFile(source.graph))
  const set = (name: string, hashes: string[]) => {
    const layer = [...editor.graph.nodes.values()].find(node => node.name === name)!
    editor.updateNodeWithUndo(layer.id, { fills: hashes.map(hash => stillFramePaint(hash)) }, 'Set pictures')
  }
  const last = editor.graph.getPages()[1]!
  const added = editor.storeImage(picture(5))
  set('One', [added])
  expect(isFigPagePending(editor.graph, last.id)).toBe(true)
  expect(await picturesIn(await serializeDocument(editor))).toEqual([...arrived, added].sort())
  // With nothing to cut, the other page is left unloaded.
  expect(isFigPagePending(editor.graph, last.id)).toBe(true)
  set('One', [])
  populateFigPage(editor.graph, last.id)
  set('Two', [])
  expect(await picturesIn(await serializeDocument(editor))).toEqual(arrived)
})

/** A design as the editor page holds it, saved in this browser. */
function designIn(store: BrowserStore, id = 'unused') {
  const { editor } = createDesignEditor()
  const controller = createAutosaveController(editor, { store, createId: () => id })
  onTestFinished(() => { controller.dispose(); editor.dispose() })
  return { editor, controller }
}
const newStore = () => createBrowserStore(createStubIndexedDB().idb)
const savedPictures = async (store: BrowserStore, id: string) => picturesIn((await store.load(id))!.bytes)
const layerNamed = ({ graph }: Editor, name: string) => [...graph.nodes.values()].find(node => node.name === name)!
function paint(editor: Editor, name: string, hash: string) {
  editor.updateNodeWithUndo(layerNamed(editor, name).id, { fills: [stillFramePaint(hash)] }, 'Set picture')
}
function addPainted({ graph }: Editor, pageId: string, name: string, hash: string) {
  graph.createNode('RECTANGLE', pageId, { name, fills: [stillFramePaint(hash)] })
}

// 3 × 2 px
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAEUlEQVR42mP4z8DwH4YZkDkAm34L9Q9fJiIAAAAASUVORK5CYII='), c => c.charCodeAt(0))

test('a picture opened as a design and then replaced is gone from the saved design', async () => {
  const store = newStore()
  const { editor, controller } = designIn(store, 'photo')
  vi.spyOn(editor, 'renderer', 'get').mockReturnValue(await headlessRenderer())
  controller.markReady()
  expect(await controller.openFile(new File([PNG], 'Photo.png'))).toBe(true)
  const [layer] = editor.graph.getChildren(editor.state.currentPageId)
  const next = editor.storeImage(picture(2))
  paint(editor, layer!.name, next)
  await controller.saveNow()
  expect(await savedPictures(store, 'photo')).toEqual([next])
})

test('a saved design opened again drops the picture that is then replaced', async () => {
  const store = newStore()
  const first = designIn(store, 'mine')
  first.controller.markReady()
  addPainted(first.editor, first.editor.state.currentPageId, 'One', first.editor.storeImage(picture(1)))
  await first.controller.saveNow()

  const { editor, controller } = designIn(store)
  expect(await controller.restore('mine')).toBe(true)
  const next = editor.storeImage(picture(2))
  paint(editor, 'One', next)
  await controller.saveNow()
  expect(await savedPictures(store, 'mine')).toEqual([next])
})

/** A file chosen with Open whose layer “One” then shows another picture: that one, and the pictures saved with it. */
async function openAndReplace(bytes: Uint8Array, id: number) {
  const store = newStore()
  const { editor, controller } = designIn(store, 'opened')
  controller.markReady()
  expect(await controller.openFile(new File([bytes.slice()], 'Downloaded.fig'))).toBe(true)
  const next = editor.storeImage(picture(id))
  paint(editor, 'One', next)
  await controller.saveNow()
  return { next, pictures: await savedPictures(store, 'opened') }
}

test('a design kept as a file and opened from there also drops the picture that is then replaced', async () => {
  const { editor, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const old = editor.storeImage(picture(1))
  addPainted(editor, page.id, 'One', old)
  const file = await serializeDocument(editor)
  const { next, pictures } = await openAndReplace(file, 2)
  expect(pictures).toEqual([next])

  // An archive that ends in a comment is one we can't read, so nothing says that its picture is ours.
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const commented = new Uint8Array([...file, 104, 105])
  commented[file.length - 2] = 2
  const unread = await openAndReplace(commented, 2)
  expect(unread.pictures).toEqual([old, unread.next].sort())

  // One whose directory isn't where its end record says is given back as it was written, never emptied.
  const large = file.slice()
  new DataView(large.buffer).setUint32(large.length - 6, 0xffffffff, true)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  expect(await withoutUnusedPictures(editor.graph, async () => ({ data: large }))).toEqual({ data: large })
  await expect(withoutUnusedPictures(editor.graph, async () => ({ data: large }), true)).rejects.toThrow('Unexpected .fig archive')
})

test('a design that memory allowed to save only whole still says which pictures are ours', async () => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => { vi.unstubAllGlobals(); editor.dispose() })
  const [old, next] = [1, 2].map(id => editor.storeImage(picture(id))) as [string, string]
  addPainted(editor, page.id, 'One', old)
  paint(editor, 'One', next)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const { data } = await withoutUnusedPictures(graph, async () => {
    const written = { data: await exportFigFile(graph) }
    vi.stubGlobal('Uint8Array', new Proxy(Uint8Array, {
      construct(kind, args) {
        if (args[0] > 100) throw new RangeError('Array buffer allocation failed')
        return Reflect.construct(kind, args)
      },
    }))
    return written
  })
  vi.unstubAllGlobals()
  expect(await picturesIn(data)).toEqual([old, next].sort())
  const opened = await openAndReplace(data, 3)
  expect(opened.pictures).toEqual([opened.next])
})

test('another program’s pictures stay through saving, opening again, a copy and a file, and only those', async () => {
  const source = createDesignEditor()
  onTestFinished(() => source.editor.dispose())
  const [shown, unread] = [1, 2].map(id => source.editor.storeImage(picture(id)))
  addPainted(source.editor, source.page.id, 'One', shown!)
  const file = await exportFigFile(source.graph)

  const store = newStore()
  const first = designIn(store, 'theirs')
  first.controller.markReady()
  expect(await first.controller.openFile(new File([file.slice()], 'Theirs.fig'))).toBe(true)
  const added = first.editor.storeImage(picture(3))
  paint(first.editor, 'One', added)
  await first.controller.saveNow()
  expect(await savedPictures(store, 'theirs')).toEqual([shown!, unread!, added].sort())

  const { editor, controller } = designIn(store, 'copy')
  expect(await controller.restore('theirs')).toBe(true)
  const next = editor.storeImage(picture(4))
  paint(editor, 'One', next)
  // Another tab saves first, so this one keeps its work as a copy.
  const { meta, bytes } = (await store.load('theirs'))!
  await store.save({ ...meta, bytes, expectedRevision: meta.revision })
  await controller.saveNow()
  expect(await savedPictures(store, 'copy')).toEqual([shown!, unread!, next].sort())
  const kept = await openAndReplace((await store.load('copy'))!.bytes, 5)
  expect(kept.pictures).toEqual([shown!, unread!, kept.next].sort())
})

/** A design of the person's own, opened again from the store, whose second page isn't loaded. */
async function twoPagesAgain() {
  const store = newStore()
  const first = designIn(store, 'two')
  first.controller.markReady()
  const { graph, state } = first.editor
  const [one, other] = [1, 2].map(id => first.editor.storeImage(picture(id)))
  addPainted(first.editor, state.currentPageId, 'One', one!)
  addPainted(first.editor, graph.createNode('CANVAS', graph.rootId, { name: 'Second' }).id, 'Two', other!)
  await first.controller.saveNow()

  const { editor, controller } = designIn(store)
  expect(await controller.restore('two')).toBe(true)
  const last = editor.graph.getPages()[1]!
  expect(isFigPagePending(editor.graph, last.id)).toBe(true)
  const next = editor.storeImage(picture(3))
  paint(editor, 'One', next)
  return { store, editor, controller, one: one!, other: other!, next }
}

test('a picture on a page not loaded yet stays, a replaced one goes, and saving then rests', async () => {
  const { store, controller, other, next } = await twoPagesAgain()
  const saves = vi.spyOn(store, 'save')
  await controller.saveNow()
  await controller.flush()
  expect(await savedPictures(store, 'two')).toEqual([other, next].sort())
  const reopened = await parseFigFile((await store.load('two'))!.bytes.slice().buffer, { populate: 'all' })
  expect([...reopened.nodes.values()].find(node => node.name === 'Two')?.fills[0]?.imageHash).toBe(other)
  await new Promise(resolve => setTimeout(resolve, 50))
  expect(controller.state.status).toBe('saved')
  expect(saves.mock.calls.length).toBeLessThanOrEqual(2)
})

test('while pages can’t be loaded, a save here keeps every picture and no file to pass on is written', async () => {
  const { store, editor, controller, one, other, next } = await twoPagesAgain()
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const load = vi.spyOn(Object.getPrototypeOf(editor.graph) as Editor['graph'], 'applyImportedStateDuring').mockImplementation(() => { throw new Error('No room') })
  onTestFinished(() => { load.mockRestore(); vi.unstubAllGlobals() })
  await controller.saveNow()
  expect(controller.state.status).toBe('saved')
  expect(log).toHaveBeenCalledWith('design.pictures.pages_failed', expect.any(Error))
  await expect(exportDesign(editor, { format: 'fig', scope: 'document' })).rejects.toThrow('Couldn’t export this design.')
  const write = vi.fn()
  vi.stubGlobal('window', { showSaveFilePicker: async () => ({ createWritable: async () => ({ write, close: async () => {} }) }) })
  expect(await controller.saveAsFile()).toBe(false)
  expect(write).not.toHaveBeenCalled()
  load.mockRestore()
  expect(await savedPictures(store, 'two')).toEqual([one, other, next].sort())
  expect(await controller.saveAsFile()).toBe(true)
  expect(await picturesIn(write.mock.calls[0]![0])).toEqual([other, next].sort())
})

// Every .fig names a picture by its content's hash; an older one may not, and the engine renames it on writing.
test('a picture under another name than its content’s hash stays another program’s, and one still shown is never cut', async () => {
  const source = createDesignEditor()
  onTestFinished(() => source.editor.dispose())
  const [shown, unread] = [1, 2].map(id => source.editor.storeImage(picture(id)))
  const older = 'a'.repeat(40)
  source.graph.images.set(older, source.graph.images.get(shown!)!)
  source.graph.images.delete(shown!)
  addPainted(source.editor, source.page.id, 'One', older)
  // The same picture chosen again and taken back is there twice, under both names, and only one of them is shown.
  source.editor.storeImage(picture(1))
  expect(await picturesIn(await serializeDocument(source.editor))).toEqual([shown])

  const file = Buffer.from(await exportFigFile(source.graph)).toString('latin1')
  const theirs = Uint8Array.from(Buffer.from(file.replaceAll(unread!, 'f'.repeat(40)), 'latin1'))
  const { pictures, next } = await openAndReplace(theirs, 3)
  expect(pictures).toEqual([shown, unread, next].sort())
  const saved = createDesignEditor()
  onTestFinished(() => saved.editor.dispose())
  await openFigBytes(saved.editor, theirs)
  await openFigBytes(saved.editor, await serializeDocument(saved.editor))
  paint(saved.editor, 'One', next)
  expect(await picturesIn(await serializeDocument(saved.editor))).toEqual([shown, unread].sort())
})
