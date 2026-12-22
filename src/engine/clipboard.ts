// Copying, cutting and pasting layers, and what a person brings in from other programs.
import type { Editor } from '@open-pencil/core'
import { prefetchFigmaSchema } from '@open-pencil/core/clipboard'
import { layoutAuthoredNodes } from '@open-pencil/core/layout'
import { classifyOpenFile } from '../open-formats.ts'
import { addPicture, placeAt, skipLocked, untilEditable, viewportCentre } from './easy.ts'

type Point = { x: number; y: number }
/** What another program put on the clipboard. */
export interface Brought { html: string; text: string; files: File[] }
/** What a copy puts there: at once a mark that this page knows it by, then in `whole` the layers as other designs and Figma read them. */
export interface Taken { html: string; text: string; whole: Promise<string> }

export class CannotAddFile extends Error {}

const MARK = 'data-hubnx-copy'

/** A copy is written at once, while the browser's event lasts, so its format has to be ready before. */
export const readyToCopy = () => prefetchFigmaSchema().catch(error => console.error('design.copy_not_ready', error))

export function createLayerClipboard(editor: Editor) {
  void readyToCopy()
  let last: { id: string; graph: Editor['graph']; copied: ReturnType<Editor['prepareCopy']> } | undefined

  function copy(): Taken | null {
    const layers = editor.getSelectedNodes()
    if (!layers.length) return null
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

  /**
   * The engine lays what comes from elsewhere on the page, beside the design, or in the flow of its layers. This puts it
   * on top of the design at a point, in the Undo step the engine records for it.
   */
  async function onTop(label: string, point: Point, add: () => Promise<unknown>, adjust?: (id: string) => void) {
    const { graph } = editor
    editor.select([])
    const stop = editor.onEditorEvent('history:changed', (change, step) => {
      if (change !== 'record' || step?.label !== label) return
      stop()
      const added = new Set(editor.state.selectedIds)
      const { parentId, layoutPositioning } = placeAt(editor, point, added)
      editor.recordEdit({ label, selection: 'restore', joinStep: step }, () => {
        for (const id of added) {
          if (parentId !== editor.state.currentPageId) graph.reparentNode(id, parentId)
          graph.updateNode(id, { layoutPositioning })
          adjust?.(id)
        }
        editor.select([...added])
      })
    })
    try { await add() } finally { stop() }
    editor.requestRender()
  }

  /** Large enough to be read with the whole design in view, and not wider than it. */
  function fitText(id: string) {
    const { graph } = editor
    const text = graph.getNode(id)!
    const design = graph.getNode(text.parentId!)!
    if (design.id === editor.state.currentPageId) return
    const middle = { x: text.x + text.width / 2, y: text.y + text.height / 2 }
    graph.updateNode(id, { fontSize: Math.max(12, Math.round(Math.min(design.width, design.height) / 18)) })
    layoutAuthoredNodes(graph, [id])
    if (text.width > design.width * 0.9) {
      middle.x = design.width / 2
      graph.updateNode(id, { textAutoResize: 'HEIGHT', width: Math.round(design.width * 0.8) })
      layoutAuthoredNodes(graph, [id])
    }
    graph.updateNode(id, { x: Math.round(middle.x - text.width / 2), y: Math.round(middle.y - text.height / 2) })
  }

  /** Pictures and drawings, each on top of the design; a design file is opened by whoever asks. */
  async function addFiles(files: readonly File[], point = viewportCentre(editor)) {
    const step = 24 / editor.state.zoom
    for (const [at, file] of files.entries()) {
      const spot = { x: point.x + at * step, y: point.y + at * step }
      const kind = classifyOpenFile(file)?.kind
      if (kind === 'raster') await addPicture(editor, file, undefined, spot)
      else if (kind !== 'svg' || !(await addDrawing(await file.text(), spot))) throw new CannotAddFile(file.name)
    }
  }

  async function addDrawing(markup: string, point: Point) {
    let added: unknown = false
    if (/<svg[\s>]/i.test(markup)) await onTop('Paste SVG', point, async () => { added = await editor.pasteSVG(markup, point.x, point.y) })
    return Boolean(added)
  }

  /** False when there is nothing on the clipboard a design can hold. */
  async function paste({ html, text, files }: Brought) {
    const { graph, state } = editor
    const page = state.currentPageId
    const id = html.match(new RegExp(`${MARK}="([\\w-]+)"`))?.[1]
    const own = id && id === last?.id ? last : undefined
    const snapshot = (await own?.copied)?.snapshot
    await untilEditable(editor)
    if (editor.graph !== graph || state.currentPageId !== page) return true
    const middle = viewportCentre(editor)
    if (snapshot) {
      // In the design it was copied from it goes back where it came from, or into the frame that is selected, as in Figma.
      if (own!.graph === graph) await editor.pasteSnapshot(snapshot)
      else await onTop('Paste', middle, () => editor.pasteSnapshot(snapshot, middle))
      return true
    }
    if (html.includes('(figma)')) {
      await onTop('Paste', middle, () => editor.pasteFromHTML(html, middle))
      return true
    }
    // Office programs add a picture of the words they copy.
    if (files.length && !(text.trim() && html.includes('schemas-microsoft-com:office'))) {
      await addFiles(files, middle)
      return true
    }
    if (!text.trim()) return false
    if (!(await addDrawing(text, middle))) {
      await onTop('Paste text', middle, () => editor.pasteText(text, middle.x, middle.y), fitText)
    }
    return true
  }

  return { copy, cut, paste, addFiles }
}
