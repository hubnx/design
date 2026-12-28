import type { Editor, EditorUndoStep } from '@open-pencil/core'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import Matrix from '@open-pencil/scene-graph/matrix'
import { importSizeError } from '../open-formats.ts'
import { restoreInstanceAltText } from './alt-text.ts'
import { keepArrivedPictures, withoutUnusedPictures } from './prune-images.ts'

type DocumentSource = { graph: Editor['graph']; state: Pick<Editor['state'], 'documentName'> }

/** The design as a .fig. One `toShare` fails where it could still hold a picture the design no longer uses. */
export async function serializeDocument({ graph, state }: DocumentSource, toShare = false): Promise<Uint8Array> {
  const write = async () => ({ data: await exportFigFile(graph, { documentName: state.documentName }) })
  return (await withoutUnusedPictures(graph, write, toShare)).data
}

/** The file itself can't be read. Anything else openFigBytes throws comes from the design that is open. */
export class UnreadableFileError extends Error {}

interface OpenOptions {
  /** A design can grow past the import limit while being edited and saved in this browser. */
  source?: 'import' | 'autosave'
  /** Asked right before the swap: false leaves the open design. */
  wanted?: () => boolean
  deferRelease?: (graph: Editor['graph'], release: () => void) => void
}

/** Whether two paths draw the same: one read back from its layer can differ in the last digits. */
function samePath(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 0.001
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return a === b
  const [one, other] = [a, b] as Record<string, unknown>[]
  return Object.keys({ ...one, ...other }).every(key => samePath(one![key], other![key]))
}

/** Whether a path being drawn or edited holds something the document doesn't yet. One point alone draws nothing. */
export function hasOpenPath(editor: Editor) {
  const { penState, nodeEditState } = editor.state
  if ((penState?.vertices.length ?? 0) > 1) return true
  const kept = nodeEditState?.origAbsNetwork
  return Boolean(kept) && !(['vertices', 'segments', 'regions'] as const).every(part => samePath(nodeEditState![part], kept![part]))
}

/** Puts it in the document, or throws. A path being edited stays open for more. */
export function keepOpenPath(editor: Editor) {
  if (!hasOpenPath(editor)) return
  const { penState, nodeEditState: path } = editor.state
  if (penState) editor.penCommit(false)
  const before = path?.origAbsNetwork
  if (path) editor.commitNodeEditChanges()
  const [from] = path?.vertices ?? []
  const [to] = path?.origAbsNetwork.vertices ?? []
  // Auto layout moves a layer whose path grew or shrank. The open path goes with it, or it would never match its layer.
  if (path && path.origAbsNetwork !== before && from && to) {
    const [x, y] = [to.x - from.x, to.y - from.y]
    path.vertices = path.vertices.map(point => ({ ...point, x: point.x + x, y: point.y + y }))
  }
  if (hasOpenPath(editor)) throw new Error('The path was not kept')
}

/**
 * Records what is being typed where a file would still have the words from before it: in a text that shows a variable,
 * and in a component or a copy of one. The typing goes on.
 */
export function keepOpenText(editor: Editor) {
  const id = editor.state.editingTextId
  const node = id ? editor.graph.getNode(id) : undefined
  if (!node) return
  const fromElsewhere = 'text' in node.boundVariables || editor.graph.closest(node.id, ({ type }) => type === 'INSTANCE' || type === 'COMPONENT')
  if (fromElsewhere) editor.runTextEditStep(() => {})
}

/** Where the canvas puts a finished stroke: the innermost frame under its start that holds all of it, or the page. The engine doesn't export its rule. */
function strokeParent(editor: Editor, points: readonly { x: number; y: number }[]) {
  const { graph, state: { currentPageId } } = editor
  let layer = graph.hitTestDropTarget(points[0]!.x, points[0]!.y, new Set(), currentPageId) ?? undefined
  while (layer && layer.id !== currentPageId) {
    const toLayer = !['GROUP', 'BOOLEAN_OPERATION', 'COMPONENT_SET'].includes(layer.type) && editor.acceptsChildren(layer.id) &&
      Matrix.invert(getWorldMatrix(layer, graph))
    const { width, height } = layer
    if (toLayer && points.every(point => {
      const { x, y } = Matrix.mapPoint(toLayer, point)
      return x >= 0 && y >= 0 && x <= width && y <= height
    })) return layer.id
    layer = graph.getNode(layer.parentId ?? '')
  }
  return currentPageId
}

/** Whether the step that ends a path closes it too, which its label doesn't say. One drawn on from a layer may have had closed parts before. */
function closesPath({ changes }: EditorUndoStep, { resumedPath }: NonNullable<Editor['state']['penState']>) {
  const before = resumedPath?.network.regions.length ?? 0
  return changes.some(step => step.kind === 'document' && (
    step.change.created.some(({ vectorNetwork }) => vectorNetwork?.regions.length) ||
    step.change.updated.some(({ fields }) => (fields?.after.vectorNetwork?.regions.length ?? 0) > before)))
}

/**
 * Leaves a path that Undo opened again, and nobody has changed since, by Redo: a step of its own would cost all that Redo
 * still holds. Never by the Redo that closes it, for it shows open now. True when no path is left open.
 */
function leaveByRedo(editor: Editor) {
  const { penState, nodeEditState } = editor.state
  const leaving = penState ? 'Draw path' : nodeEditState && !hasOpenPath(editor) ? 'Leave path' : null
  const next = editor.undo.peekRedo()
  if (leaving && next?.label === leaving && !(penState && closesPath(next, penState))) editor.undo.redo()
  return !editor.state.penState && !editor.state.nodeEditState
}

/** Ends typing, nudges, strokes and paths on the design and page they were made in, or throws while a path can't be kept. With none in progress it changes nothing. */
export function endEdits(editor: Editor) {
  leaveByRedo(editor)
  const changed = hasOpenPath(editor)
  keepOpenPath(editor)
  const { penState, nodeEditState, pencilState, editingTextId, activeTool } = editor.state
  if (penState) editor.penCommit(false)
  if (pencilState) editor.pencilCommit(strokeParent(editor, pencilState.points))
  // A path just kept is put back as its layer has it: keeping it once more would add an Undo step for its last digits.
  if (nodeEditState) editor.exitNodeEditMode(!changed, { release: true })
  if (editingTextId) editor.commitTextEdit()
  // A connector waiting for its second click has no end to keep: it goes with its tool, which is then taken up again.
  if (activeTool === 'CONNECTOR') { editor.setTool('SELECT'); editor.setTool(activeTool) }
  editor.flushNudge()
}

/**
 * Whatever ends a path or a stroke ends it as endEdits does: a tool's key, Enter, Escape or a click beside the path. The
 * engine alone drops a Pencil stroke whose mouse is down, also for the hand that Space holds, and leaves a path that Undo
 * opened again with a step of its own.
 */
export function guardEdits(editor: Editor, commitHiddenDrafts: () => boolean) {
  const { setTool, penCommit, exitNodeEditMode, deleteSelected, toggleNodeLock, toggleLock } = editor
  // Keep spacing as its own step while the layers are still editable. The selection lock runs its own batch.
  editor.deleteSelected = () => { if (commitHiddenDrafts()) deleteSelected() }
  editor.toggleNodeLock = id => { if (commitHiddenDrafts()) toggleNodeLock(id) }
  editor.toggleLock = () => { if (commitHiddenDrafts()) toggleLock() }
  editor.setTool = (tool, options) => {
    const { activeTool, nodeEditState, pencilState, penState } = editor.state
    // The pen goes on with a path being drawn or edited, Move with one being edited, and a tool only held with either.
    const leavesPath = !options?.held && tool !== 'PEN' && (penState || (nodeEditState && tool !== 'SELECT'))
    if (leavesPath || (pencilState && tool !== activeTool)) endEdits(editor)
    setTool(tool, options)
  }
  editor.penCommit = (closed) => { if (closed || !leaveByRedo(editor)) penCommit(closed) }
  editor.exitNodeEditMode = (commit, options) => { if (!commit || !leaveByRedo(editor)) exitNodeEditMode(commit, options) }
  return () => { Object.assign(editor, { setTool, penCommit, exitNodeEditMode, deleteSelected, toggleNodeLock, toggleLock }) }
}

export async function openFigBytes(editor: Editor, bytes: Uint8Array | ArrayBuffer, options: OpenOptions = {}): Promise<boolean> {
  if (options.source !== 'autosave') {
    const error = importSizeError(bytes.byteLength)
    if (error) throw error
  }
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  if (!view.byteLength) throw new UnreadableFileError('This file is empty.')
  // Copy into a tight ArrayBuffer and parse completely before swapping, so corrupt files leave the editor untouched.
  const graph = await parseFigFile(new Uint8Array(view).buffer, { populate: 'first-page' })
    .catch((cause: unknown) => { throw new UnreadableFileError('This file isn’t a .fig file, or is damaged.', { cause }) })
  const previous = editor.graph
  function release(target: Editor['graph']) {
    try { editor.releaseGraphResources(target) }
    catch (error) { console.error('design.open.release_failed', error) }
  }
  try {
    if (!graph.getPages().length) throw new UnreadableFileError('This file has no pages.')
    restoreInstanceAltText(graph)
    keepArrivedPictures(graph, view)
    if (options.wanted?.() === false) return false
    endEdits(editor)
    editor.replaceGraph(graph)
  } catch (error) {
    // replaceGraph can throw from a listener after installing the new graph.
    if (editor.graph !== graph) throw error
    console.error('design.open.replace_failed', error)
  } finally {
    if (editor.graph !== graph) release(graph)
  }
  if (options.deferRelease) options.deferRelease(previous, () => release(previous))
  else release(previous)
  try { editor.zoomToFit() }
  catch (error) { console.error('design.open.fit_failed', error) }
  return true
}
