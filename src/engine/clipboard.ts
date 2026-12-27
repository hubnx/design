// Copying, cutting and pasting layers, and what a person brings in from other programs.
import type { Editor } from '@open-pencil/core'
import { prefetchFigmaSchema } from '@open-pencil/core/clipboard'
import { createSVGNodesFromImport, isSVGMarkup, loadSVGStyles, prepareSVGImport, svgImportFonts } from '@open-pencil/core/io/formats/svg'
import { layoutAuthoredNodes } from '@open-pencil/core/layout'
import { fontManager, prepareGraphFonts } from '@open-pencil/core/text'
import { SceneGraph, type SceneNode } from '@open-pencil/scene-graph'
import { classifyOpenFile } from '../open-formats.ts'
import { keepInstanceAltText, restoreInstanceAltText } from './alt-text.ts'
import { addArrivals, addOnTop, destination, placeAt, putOnTop, readPicture, skipLocked, startingSize, startingStyle, viewportCentre, type Arrival } from './easy.ts'

type Point = { x: number; y: number }
/** What another program put on the clipboard. */
export interface Brought { html: string; text: string; files: File[] }
/** What a copy puts there: at once a mark that this page knows it by, then in `whole` the layers as other designs and Figma read them. */
export interface Taken { html: string; text: string; whole: Promise<string> }

/** Some of the files couldn't be added; the others are in the design. */
export class CannotAddFiles extends Error {
  names: string[]
  constructor(names: string[]) {
    super(names.join(', '))
    this.names = names
  }
}

const MARK = 'data-hubnx-copy'

/** A copy is written at once, while the browser's event lasts, so its format has to be ready before. */
export const readyToCopy = () => prefetchFigmaSchema().catch(error => console.error('design.copy_not_ready', error))

/** Office programs and spreadsheets add a picture of the words they copy; a copied picture brings its address or its file's name at most. */
function meansWords(html: string, text: string, files: File[]) {
  const words = text.trim()
  if (!words || files.some(({ name }) => name === words)) return false
  if (!html) return !/^(https?|file|data|blob):\S+$/i.test(words)
  return Boolean(html.replace(/<(style|script|title)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<[^>]*>|&nbsp;/gi, '').trim())
}

export function createLayerClipboard(editor: Editor) {
  void readyToCopy()
  let last: { id: string; graph: Editor['graph']; copied: ReturnType<Editor['prepareCopy']> } | undefined

  function copy(): Taken | null {
    editor.flushNudge() // else a nudge just before it would be recorded after the cut or the paste
    const layers = editor.getSelectedNodes()
    if (!layers.length) return null
    keepInstanceAltText(editor.graph, editor.state.selectedIds)
    const id = crypto.randomUUID()
    const html = `<span ${MARK}="${id}"></span>`
    // It takes the layers as they are now, before its first wait.
    last = { id, graph: editor.graph, copied: editor.prepareCopy() }
    last.copied.catch(readyToCopy)
    return {
      html, text: layers.map(({ type, name, text }) => type === 'TEXT' ? text : name).join('\n'),
      whole: last.copied.then(payload => payload.html + html),
    }
  }

  function cut() {
    if (skipLocked(editor)) return null
    const taken = copy()
    if (taken) editor.deleteSelected()
    return taken
  }

  /** The layers the engine has just pasted, put on top of the design at a point, in the Undo step it recorded for them: it leaves them beside the design, or in the flow of its layers. */
  function moveOnTop(point: Point, joinStep = editor.undo.peekUndo()!) {
    const { graph, state } = editor
    const added = [...state.selectedIds]
    const { parentId, layoutPositioning } = placeAt(editor, point, new Set(added))
    editor.recordEdit({ label: joinStep.label, selection: 'restore', joinStep }, () => {
      restoreInstanceAltText(graph)
      for (const id of added) {
        if (parentId !== state.currentPageId) graph.reparentNode(id, parentId)
        graph.updateNode(id, { layoutPositioning })
      }
      putOnTop(editor, added)
      editor.select(added)
    })
    editor.requestRender()
  }

  /** Nothing selected or entered, as the engine puts what it pastes in there, and nothing typed or nudged still open, which would come between the paste and its step. */
  function letGo() {
    editor.commitTextEdit()
    editor.flushNudge()
    editor.select([])
    editor.exitContainers()
  }

  // The engine reads Figma's format before it adds the layers, so its next step is waited for. One at a time: each waits for its own.
  let reading: Promise<unknown> = Promise.resolve()
  /** False when there were no layers in it. */
  async function pasteLayers(html: string, point: Point, stays: () => Promise<boolean>) {
    const before = reading
    const added = Promise.withResolvers<boolean>()
    reading = added.promise
    await before
    const stop = editor.onEditorEvent('history:changed', (change, step) => {
      if (change !== 'record' || step?.label !== 'Paste') return
      stop()
      moveOnTop(point, step)
      added.resolve(true)
    })
    try {
      if (!(await stays())) return true
      letGo()
      await editor.pasteFromHTML(html, point)
    } finally {
      stop()
      added.resolve(false)
    }
    return added.promise
  }

  /** Pictures and drawings, together on top of the design; a design file is opened by whoever asks. */
  async function addFiles(files: readonly File[], point = viewportCentre(editor)) {
    const stays = destination(editor)
    const arrivals: Arrival[] = []
    const added: string[] = []
    const refused: string[] = []
    // One after another: a phone has no room for twenty photos at once.
    for (const file of files) {
      try {
        const kind = classifyOpenFile(file)?.kind
        const arrival = kind === 'raster' ? await readPicture(editor, file)
          : kind === 'svg' ? await readDrawing(await file.text(), file.name.replace(/\.svg$/i, '')) : null
        if (arrival) arrivals.push(arrival)
        ;(arrival ? added : refused).push(file.name)
      } catch (error) {
        console.error('design.add_file_failed', file.name, error)
        refused.push(file.name)
      }
    }
    if (!(await stays())) return
    if (added.length) addOnTop(editor, `Add ${added.length === 1 ? added[0] : `${added.length} files`}`, arrivals, point)
    if (refused.length) throw new CannotAddFiles(refused)
  }

  /** An SVG as layers. Null when it isn't one, or draws nothing. */
  async function readDrawing(markup: string, name?: string): Promise<Arrival | null> {
    const { graph } = editor
    if (!isSVGMarkup(markup)) return null
    if (/<style[\s>]/i.test(markup)) await loadSVGStyles()
    const drawing = prepareSVGImport(markup)
    if (!drawing || !drawing.paths.length && !drawing.texts.length) return null
    // Its fonts first: how wide its words are depends on them. One that isn't here is replaced, as in any design.
    await Promise.all(svgImportFonts(drawing).map(({ family, style, characters }) => fontManager.loadFont(family, style, characters).catch(() => null)))
    return { width: drawing.width, height: drawing.height, make(parentId, { x, y, width, height, layoutPositioning }) {
      const fitted = width < Math.round(drawing.width) ? prepareSVGImport(markup, { fit: { width, height } }) : drawing
      // No paper behind it: a logo is meant to let the design through.
      const layer = createSVGNodesFromImport(graph, parentId, fitted!, { name, x, y, transparentFrame: true })
      if (!layer) throw new Error('This SVG draws nothing')
      graph.updateNode(layer.id, { layoutPositioning })
      layoutAuthoredNodes(graph, [layer.id])
      return layer
    } }
  }

  /** Words become a text round a point, starting as added ones do, and no wider than the design. */
  async function addWords(text: string, point: Point, stays: () => Promise<boolean>) {
    const { graph, state } = editor
    // Set on a sheet of their own first: how wide they are says where they begin, and that what colour can be read there.
    const trial = new SceneGraph()
    const sheet = trial.getPages()[0]!.id
    const set = trial.createNode('TEXT', sheet, { text, textAutoResize: 'WIDTH_AND_HEIGHT' })
    // Some scripts have a font of their own.
    await prepareGraphFonts(trial, [sheet]).catch(error => console.error('design.paste_fonts_failed', error))
    if (!(await stays())) return
    const { parentId, x, y, layoutPositioning } = placeAt(editor, point)
    const design = parentId === state.currentPageId ? null : graph.getNode(parentId)!
    const fit = (changes: Partial<SceneNode>) => { trial.updateNode(set.id, changes); layoutAuthoredNodes(trial, [set.id]) }
    fit(startingSize(design))
    const wide = design && set.width > design.width * 0.9
    if (wide) fit({ textAutoResize: 'HEIGHT', width: Math.round(design.width * 0.8) })
    const { fontSize, textAutoResize, width, height } = set
    const [left, top] = [Math.round((wide ? design.width / 2 : x) - width / 2), Math.round(y - height / 2)]
    const begin = { x: point.x + left - x, y: point.y + top - y + 0.6 * fontSize }
    addArrivals(editor, 'Paste text', () => [graph.createNode('TEXT', parentId, {
      text, x: left, y: top, width, height, textAutoResize, layoutPositioning, ...startingStyle(editor, parentId, begin),
    }).id])
  }

  /** False when there is nothing on the clipboard a design can hold. */
  async function paste({ html, text, files }: Brought) {
    const { graph } = editor
    const stays = destination(editor)
    const middle = viewportCentre(editor)
    const id = html.match(new RegExp(`${MARK}="([\\w-]+)"`))?.[1]
    const own = id && id === last?.id ? last : undefined
    const snapshot = (await own?.copied)?.snapshot
    if (!(await stays())) return true
    if (snapshot && own!.graph === graph) {
      // In the design it was copied from it goes back where it came from, or into the frame that is selected, as in Figma.
      editor.commitTextEdit()
      editor.flushNudge()
      await editor.pasteSnapshot(snapshot)
      return true
    }
    if (snapshot) {
      letGo()
      const step = editor.undo.peekUndo()
      // The layers are there before its first wait, which is for their fonts.
      const pasted = editor.pasteSnapshot(snapshot, middle)
      if (editor.undo.peekUndo() !== step) moveOnTop(middle)
      await pasted
      return true
    }
    // Words about Figma can hold its mark too, so without layers in it the rest is looked at.
    if (html.includes('(figma)') && await pasteLayers(html, middle, stays)) return true
    if (files.length && !meansWords(html, text, files)) {
      await addFiles(files, middle)
      return true
    }
    if (!text.trim()) return false
    const drawing = await readDrawing(text)
    if (!drawing) await addWords(text, middle, stays)
    else if (await stays()) addOnTop(editor, 'Paste SVG', [drawing], middle)
    return true
  }

  return { copy, cut, paste, addFiles }
}
