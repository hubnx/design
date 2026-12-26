import { BOARD_TOOL_SHORTCUTS, sampleScenePixels, scenePixelColor, TOOL_SHORTCUTS, type Editor } from '@open-pencil/core'
import { DEFAULT_FONT_FAMILY, HANDLE_HIT_RADIUS, ROTATION_HANDLE_DISTANCE } from '@open-pencil/core/constants'
import { populateAllFigPages } from '@open-pencil/core/io/formats/fig'
import { createSceneGeometry, pressesTinyLayer, rotationHandleLayout, selectionBounds, selectionHandleRect, transformZoneAt } from '@open-pencil/core/geometry'
import { collectNodeFontFaces, fontManager, nearestFamilyFace, runsAfterTyping, shownTextStyle, type FamilyFace } from '@open-pencil/core/text'
import type { Fill, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { colorToFill, colorToHex, colorToSRGBHex, convertColor, parseColor, readableForeground } from '@open-pencil/scene-graph/color'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import { standardStyleName } from '@open-pencil/scene-graph/font-style'
import { isGradientFill } from '@open-pencil/scene-graph/gradient'
import { imageHeader } from '@open-pencil/scene-graph/images'
import { findInstanceAncestor, hasInstanceOverride as hasLayerOverride, resolveCopyPath } from '@open-pencil/scene-graph/instances'
import { bindingOverrideField, deleteInstanceOverride, hasInstanceOverride } from '@open-pencil/scene-graph/instances/overrides'
import { paintOrder } from '@open-pencil/scene-graph/layout'
import { paragraphStylesAfterEdit } from '@open-pencil/scene-graph/text'
import { DEFAULT_HISTORY_LIMIT } from '@open-pencil/scene-graph/undo'
import { variableBindingOwner } from '@open-pencil/scene-graph/variables'
import Matrix from '@open-pencil/scene-graph/matrix'
import { paintShows, stillFramePaint } from '@open-pencil/scene-graph/paints'
import { EDITOR_COMMAND_METADATA, editorCommandShortcuts, type EditorCommandId } from '@open-pencil/vue/editor/commands'
import { watch } from 'vue'
import { altTextData, picturePath, restoreInstanceAltText, samePictures } from './alt-text.ts'
import { pictureCovers } from './picture-cover.ts'

export { localFonts } from './user-fonts.ts'
export const pictureTypes = ['image/png', 'image/jpeg', 'image/webp']

export function isLocked(editor: Editor, id: string) {
  return Boolean(editor.graph.closest(id, node => node.locked))
}

/** A value set by hand leaves the variable it followed, which would undo it when the file is opened. */
function manualChanges(node: SceneNode, changes: Partial<SceneNode>, followed: (field: string) => boolean) {
  const follows = (bound: Record<string, string> = {}) => Object.keys(bound).some(followed)
  const free = (bound: Record<string, string>) => Object.fromEntries(Object.entries(bound).filter(([field]) => !followed(field)))
  if (follows(node.boundVariables)) changes.boundVariables = free(node.boundVariables)
  const runs = changes.styleRuns ?? node.styleRuns
  if (runs.some(run => follows(run.style.boundVariables))) {
    changes.styleRuns = runs.map(run => run.style.boundVariables
      ? { ...run, style: { ...run.style, boundVariables: free(run.style.boundVariables) } } : run)
  }
  return changes
}

const bindingFields = ['boundVariables', bindingOverrideField('text')]
const textFields = ['text', 'styleRuns', 'textParagraphs', 'width', 'height', ...bindingFields]

function fieldState(graph: SceneGraph, node: SceneNode, instance?: SceneNode) {
  const { text, styleRuns, textParagraphs, boundVariables } = node
  const inherited = new Map<string, string[]>()
  function remember(owner: SceneNode, fields: string[]) {
    inherited.set(owner.id, fields.filter(field => !hasInstanceOverride(owner.instanceOverrides, owner.id, node.id, field)))
  }
  if (instance) {
    remember(instance, textFields)
    // A binding on a nested copy is also recorded on its outer instance.
    const owner = variableBindingOwner(graph, node)
    if (owner !== instance) remember(owner, bindingFields)
  }
  return { changes: { text, styleRuns, textParagraphs, boundVariables }, inherited, groupStart: false }
}

export type FieldInput = { text: string; caret: number; inputType: string; insertedLength?: number }
type FieldState = ReturnType<typeof fieldState>
type FieldHistory = { states: FieldState[]; index: number; group?: string }
const fieldHistory = new WeakMap<SceneNode, FieldHistory>()

function historyFor(graph: SceneGraph, node: SceneNode, instance?: SceneNode): FieldHistory | undefined {
  const history = fieldHistory.get(node)
  const current = history?.states[history.index]?.changes
  // Undo from the toolbar or formatting on the canvas can change the same layer.
  if (current && current.text === node.text && current.styleRuns === node.styleRuns &&
      current.textParagraphs === node.textParagraphs && current.boundVariables === node.boundVariables) return history
  fieldHistory.delete(node)
  if (instance || node.styleRuns.length || node.textParagraphs.length || 'text' in node.boundVariables) {
    return { states: [fieldState(graph, node, instance)], index: 0 }
  }
}

// updateNode claims the fields it writes even when Undo returns them to their inherited values.
function restoreInheritance(graph: SceneGraph, node: SceneNode, state: FieldState) {
  for (const [id, fields] of state.inherited) {
    const owner = graph.getNode(id)
    if (!owner) continue
    graph.willChangeNode(owner)
    for (const field of fields) deleteInstanceOverride(owner.instanceOverrides, id, node.id, field)
    graph.updateNode(id, { instanceOverrides: owner.instanceOverrides })
  }
}

// The browser groups keystrokes itself. Match the value it restored to the formatting
// it had then, even when several inputs made up one native Undo or Redo.
export function editField(editor: Editor, node: SceneNode, { text, caret, inputType, insertedLength = 1 }: FieldInput, coalesceKey: string) {
  const instance = findInstanceAncestor(editor.graph, node.id)
  const history = historyFor(editor.graph, node, instance)
  let restore = -1
  if (history && inputType === 'historyUndo') {
    const { states, index } = history
    const match = states.findLastIndex((state, i) => i < index && state.changes.text === text)
    // Retyping a selection can pass through its original words without their
    // formatting. Prefer the start of that typing group when both match.
    const start = states.findLastIndex((state, i) => i <= match && state.groupStart)
    restore = states[start]?.changes.text === text ? start : match
  }
  if (history && inputType === 'historyRedo') restore = history.states.findIndex((state, i) => i > history.index && state.changes.text === text)
  const restored = history?.states[restore]
  // Undo and Redo can change just the formatting when the same words were retyped.
  if (!restored && node.text === text) return
  editor.recordEdit({ label: 'Edit text', selection: 'keep', coalesceKey }, () => {
    // The graph records a per-field override on the instance, including an explicit unbind.
    const binding = restored?.changes.boundVariables.text
    if (binding) editor.graph.bindVariable(node.id, 'text', binding)
    else if (node.boundVariables.text) editor.graph.unbindVariable(node.id, 'text')
    const changes = restored?.changes ?? manualChanges(node, fieldTextChanges(node, text, caret), field => field === 'text')
    editor.updateNode(node.id, changes)
    if (restored) restoreInheritance(editor.graph, node, restored)

    const propertyId = node.componentPropertyReferences.find(ref => ref.field === 'TEXT')?.propertyId
    if (!propertyId) return
    if (instance) {
      if (propertyId in instance.componentPropertyAssignments) editor.setInstanceComponentProperty(instance.id, propertyId, text)
      return
    }
    const owner = editor.getComponentPropertyAuthoring(node.id)?.owners.find(component =>
      component.componentPropertyDefinitions.some(definition => definition.id === propertyId))
    if (owner) editor.setComponentPropertyDefault(owner.id, propertyId, text)
  })
  if (history) {
    const group = `${coalesceKey}:${inputType}`
    if (restore < 0) {
      const { states, index } = history
      // Typing over a selection starts another group even if focus and inputType stayed the same.
      const replaced = inputType === 'insertText' && text.length - states[index]!.changes.text.length < insertedLength
      if (replaced || group !== history.group) states[index]!.groupStart = true
      states.length = index + 1
      // Undo can cross several groups. Discard intermediate keystrokes before group boundaries.
      if (states.length === DEFAULT_HISTORY_LIMIT) {
        states.splice(Math.max(0, states.findIndex(state => !state.groupStart)), 1)
      }
      states.push(fieldState(editor.graph, node, instance))
    }
    history.group = group
    history.index = restore < 0 ? history.states.length - 1 : restore
    fieldHistory.set(node, history)
  }
  editor.requestRender()
}

/** The field reports the whole value. Give the canvas typing helpers the range that changed. */
function fieldTextChanges(node: SceneNode, text: string, caret = text.length) {
  const { text: before, styleRuns, textParagraphs } = node
  if (!styleRuns.length && !textParagraphs.length) return { text }

  // The text after the caret stayed put. Reserve it first so typing another copy of
  // the next letter doesn't move the original letter's formatting onto the copy.
  let start = 0
  const tail = text.length - caret
  const limit = Math.min(before.length, text.length) - tail
  while (start < limit && before[start] === text[start]) start++
  let end = before.length
  let insertedEnd = text.length
  while (end > start && insertedEnd > start && before[end - 1] === text[insertedEnd - 1]) {
    end--
    insertedEnd--
  }
  return {
    text,
    styleRuns: runsAfterTyping(styleRuns, before.length, start, end, insertedEnd - start),
    textParagraphs: paragraphStylesAfterEdit(textParagraphs, before, start, end, text.slice(start, insertedEnd)),
  }
}

// The keys that change, move or remove what is selected: the engine reads no lock for them.
export const layerKeys = [
  ...(Object.keys(EDITOR_COMMAND_METADATA) as EditorCommandId[])
    .filter(id => /^selection\.(?!select|toggleLock|goTo)/.test(id)).flatMap(id => editorCommandShortcuts(id)),
  ...['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'Delete', 'Alt+Delete'] as const,
]

const toolKeys = { ...TOOL_SHORTCUTS, ...BOARD_TOOL_SHORTCUTS }
/** Keys of the tools Easy view doesn't show, a board's too: a stray one would make the next click draw into the design. */
export const hiddenToolKeys = (Object.keys(toolKeys) as (keyof typeof toolKeys)[])
  .filter(key => !['SELECT', 'HAND', 'TEXT'].includes(toolKeys[key]))

export function unlockedSelection(editor: Editor) {
  return [...editor.state.selectedIds].filter(id => !isLocked(editor, id))
}

/** Leaves the locked layers out of a selection before a key changes it. True when it held nothing else. */
export function skipLocked(editor: Editor) {
  const free = unlockedSelection(editor)
  const count = editor.state.selectedIds.size
  if (free.length && free.length < count) editor.select(free)
  return count > 0 && !free.length
}

/** Handles extend beyond the layer, in screen pixels even when the canvas is zoomed. */
export function hitsLockedSelection(editor: Editor, point: { x: number; y: number }) {
  const nodes = editor.getSelectedNodes()
  if (!nodes.length) return false
  const geometry = createSceneGeometry(editor.graph, editor.state.rotationPreview)
  const zoom = editor.state.zoom
  const single = nodes.length === 1 ? nodes[0] : null
  const box = single ? selectionHandleRect(single) : selectionBounds(geometry, nodes)
  const local = single ? geometry.toLocal(single, point) : point
  if (!local) return false
  if (transformZoneAt(local, box, zoom) || pressesTinyLayer(local, box, zoom)) return true
  const rotation = single ? geometry.toWorld(single, rotationHandleLayout(single, geometry, zoom, box).handle)
    : { x: box.x + box.width / 2, y: box.y - ROTATION_HANDLE_DISTANCE / zoom }
  if (Math.hypot(point.x - rotation.x, point.y - rotation.y) * zoom <= HANDLE_HIT_RADIUS) return true
  const { graph, state } = editor
  if (!nodes.some(node => graph.isPointInNode(node.id, point.x, point.y) && isLocked(editor, node.id))) return false
  // A normal hit test skips locked layers, so it can't tell a foreground shape from the background underneath.
  const hit = graph.hitTestSelectable(point.x, point.y, state.currentPageId, state.selectedIds, { locked: true })
  return !hit || hit.locked
}

function covers(fill: Fill, node: SceneNode, { images }: SceneGraph) {
  if (fill.opacity < 1 || (fill.blendMode && fill.blendMode !== 'NORMAL')) return false
  if (fill.type === 'SOLID') return fill.color.a >= 1
  if (fill.type === 'IMAGE') return pictureCovers(fill, node, images.get(fill.imageHash ?? ''))
  return Boolean(fill.gradientStops?.every(stop => stop.color.a >= 1))
}

/** Whether every character of a text has fills of its own. */
const paintedApart = ({ text, styleRuns }: SceneNode) =>
  text.length > 0 && styleRuns.reduce((sum, { length, style }) => sum + (style.fills ? length : 0), 0) >= text.length

// Fills paint first to last: only those from the topmost covering one up can be seen, and none of the layer's where the
// parts of a drawing, or all the characters of a text, carry their own.
export function seenFills(graph: SceneGraph, node: SceneNode, fills = node.fills) {
  if (node.vectorNetwork?.regions.some(region => region.fills || region.fillStyleId)) return []
  if (fills === node.fills && paintedApart(node)) return []
  const shown = fills.filter(paintShows)
  return shown.slice(Math.max(0, shown.findLastIndex(fill => covers(fill, node, graph))))
}

export function picturePaint(graph: SceneGraph, node: SceneNode) {
  const seen = seenFills(graph, node)
  const image = seen.findLast(fill => fill.type === 'IMAGE')
  if (image || (node.type !== 'RECTANGLE' && node.type !== 'ELLIPSE')) return image
  return seen.findLast(fill => isGradientFill(fill.type)) ?? seen.findLast(fill => fill.type === 'SOLID')
}

export function viewportCentre(editor: Editor) {
  const { width, height } = editor.getViewportSize()
  return editor.screenToCanvas(width / 2, height / 2)
}

/** Where a layer added at a point of the page goes: on top of the design there, outside its layout, or on the page. `added` are layers that wait there for their place. */
export function placeAt(editor: Editor, point: { x: number; y: number }, added: ReadonlySet<string> = new Set()) {
  const { graph, state: { currentPageId: page } } = editor
  // The outermost frame, in groups and sections or not. One inside a component is that component's to change.
  let design: SceneNode | undefined
  let layer = graph.hitTestDropTarget(point.x, point.y, added, page) ?? undefined
  while (layer && layer.id !== page) {
    if (layer.type === 'FRAME') design = layer
    else if (layer.type !== 'GROUP' && layer.type !== 'SECTION') design = undefined
    layer = graph.getNode(layer.parentId ?? '')
  }
  const toDesign = design && !isLocked(editor, design.id) && Matrix.invert(getWorldMatrix(design, graph))
  if (!design || !toDesign) return { ...point, parentId: page, layoutPositioning: 'AUTO' as const }
  const layoutPositioning = design.layoutMode === 'NONE' ? 'AUTO' as const : 'ABSOLUTE' as const
  return { ...Matrix.mapPoint(toDesign, point), parentId: design.id, layoutPositioning }
}

/** The layers in a frame, group or page as they are seen, the top one last: a frame set to *First on top* draws its first there. */
export function layersOf({ graph }: Editor, id: string) {
  const parent = graph.getNode(id)
  return parent ? paintOrder(parent).map(child => graph.getNode(child)!) : []
}

/** Puts new layers above the others beside them, the last one topmost. Part of the edit that adds them. */
export function putOnTop({ graph }: Editor, ids: string[]) {
  for (const id of ids) {
    const parent = graph.getNode(graph.getNode(id)?.parentId ?? '')
    if (!parent || paintOrder(parent).at(-1) === id) continue
    const firstOnTop = parent.childIds.length > 1 && paintOrder(parent)[0] === parent.childIds.at(-1)
    graph.insertChildAt(id, parent.id, firstOnTop ? 0 : parent.childIds.length)
  }
}

/** Black or white, whichever reads better on most of what the canvas shows where the words go: a photo or a gradient is lighter in one place than in another. */
function inkOn(editor: Editor, middle: { x: number; y: number }, fontSize: number) {
  const { graph, renderer, state } = editor
  const [size, wide] = [31, 3 * fontSize]
  const pixels = renderer && sampleScenePixels(renderer.ck, renderer, graph, state.currentPageId, middle.x, middle.y, size, size / wide)
  if (!pixels) return
  // A line is about a third as high as those first letters are wide.
  const [top, bottom] = [10, 20]
  let white = 0
  for (let row = top; row <= bottom; row++) {
    for (let column = 0; column < size; column++) white += readableForeground(scenePixelColor(pixels, column, row)).r
  }
  return colorToFill(white > (bottom - top + 1) * size / 2 ? '#ffffff' : '#000000')
}

/** How large words start in a design: enough to be read with all of it in view. */
export function startingSize(design?: SceneNode | null): Partial<SceneNode> {
  return design?.type === 'FRAME' ? { fontSize: Math.max(12, Math.round(Math.min(design.width, design.height) / 18)) } : {}
}

/** How words start whose first line begins at a point of the page: large enough, and black or white by what is behind its first letters. */
export function startingStyle(editor: Editor, parentId: string, { x, y }: { x: number; y: number }): Partial<SceneNode> {
  const size = startingSize(editor.graph.getNode(parentId))
  const letters = size.fontSize ?? 14
  const ink = inkOn(editor, { x: x + 1.5 * letters, y }, letters)
  return { ...size, ...ink && { fills: [ink] } }
}

/**
 * Adds a text on top of the design at a point of the page, or in the middle of the view, and opens it for typing. What is
 * typed until it is left is part of the same Undo step; a text left empty is taken away again.
 */
export function startText(editor: Editor, point = viewportCentre(editor)) {
  const { graph, state, undo } = editor
  editor.commitTextEdit()
  editor.flushNudge()
  editor.setTool('SELECT')
  const { parentId, x, y, layoutPositioning } = placeAt(editor, point)
  const style = startingStyle(editor, parentId, point)
  const label = 'Add text'
  let id = ''
  const hasWords = () => Boolean(graph.getNode(id)?.text.trim())
  const { undoAction } = editor
  undo.beginBatch(label)
  const stops = [
    () => { editor.undoAction = undoAction },
    // Without words it is no part of the history yet: what is redone, or added meanwhile, goes on beside it.
    undo.onBeforeHistory(() => { if (hasWords()) end(true) }),
    editor.onEditorEvent('graph:replaced', () => end(true)),
  ]
  // It is then all that Undo takes back.
  editor.undoAction = () => hasWords() ? undoAction() : editor.commitTextEdit()
  function end(keep: boolean) {
    if (!stops.length) return
    for (const stop of stops.splice(0)) stop()
    // A design opened meanwhile has a history of its own.
    if (editor.graph !== graph) return
    if (keep) undo.commitBatch()
    else undo.rollbackBatch()
  }
  try {
    editor.recordEdit({ label, selection: 'restore' }, () => {
      id = editor.createShape('TEXT', x, y, 0, 0, parentId)
      // The line's middle, about 0.6 of its size down, comes where the person pointed.
      graph.updateNode(id, { y: y - 0.6 * (style.fontSize ?? 0), textAutoResize: 'WIDTH_AND_HEIGHT', layoutPositioning, ...style })
      putOnTop(editor, [id])
      editor.select([id])
    })
    stops.push(watch(() => state.editingTextId, edited => { if (edited !== id) end(hasWords()) }, { flush: 'sync' }))
    editor.startTextEditing(id)
  } catch (error) {
    end(false)
    throw error
  }
}

/** Resolves once the design may change: a save, or a file being opened, holds it still for a moment. */
function untilEditable(editor: Editor) {
  return new Promise<void>(resolve => {
    const stop = editor.onEditorEvent('document:read-only-changed', check)
    function check() {
      if (editor.state.hostRestrictions.readOnly) return
      stop()
      resolve()
    }
    check()
  })
}

/** Notes where something from elsewhere is to go. Asked once that is read, says whether the same page of the same design is open and may change. */
export function destination(editor: Editor) {
  const { graph, state } = editor
  const page = state.currentPageId
  return async () => {
    await untilEditable(editor)
    return editor.graph === graph && state.currentPageId === page
  }
}

/** Something from elsewhere, read and measured, that waits for its place: `make` draws its layer there, at that size. */
export interface Arrival {
  width: number
  height: number
  make: (parentId: string, place: { x: number; y: number; width: number; height: number; layoutPositioning: SceneNode['layoutPositioning'] }) => SceneNode
}

async function readImage(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const header = imageHeader(bytes)
  if (!header || !pictureTypes.includes(header.type)) throw new Error('Expected a PNG, JPEG or WebP')
  const bitmap = await createImageBitmap(file)
  const { width, height } = bitmap
  bitmap.close()
  return { bytes, width, height }
}

export async function readPicture(editor: Editor, file: File): Promise<Arrival> {
  const { graph } = editor
  const { bytes, width, height } = await readImage(file)
  return { width, height, make: (parentId, place) => graph.createNode('RECTANGLE', parentId, {
    name: file.name.replace(/\.[^.]+$/, '') || file.name, fills: [stillFramePaint(editor.storeImage(bytes))], ...place,
  }) }
}

/** Adds something from elsewhere on top of its design, as a step of its own: what is being typed meanwhile goes on, and neither is undone with the other. */
export function addArrivals(editor: Editor, label: string, add: () => string[]) {
  editor.runTextEditStep(() => {}) // the words so far, like a nudge, come before it
  editor.flushNudge()
  editor.recordEdit({ label, selection: 'restore', ownStep: true }, () => {
    const added = add()
    putOnTop(editor, added)
    const { editingTextId, penState, nodeEditState } = editor.state
    if (!editingTextId && !penState && !nodeEditState) editor.select(added)
  })
  editor.requestRender()
}

/** Adds what was read round a point of the page, on top of the design there and small enough to be seen whole, each a little further on. One Undo step. */
export function addOnTop(editor: Editor, label: string, arrivals: readonly Arrival[], middle: { x: number; y: number }) {
  const { graph, state } = editor
  const { parentId, x, y, layoutPositioning } = placeAt(editor, middle)
  const onPage = parentId === state.currentPageId
  const view = editor.getViewportSize()
  const room = onPage ? { width: view.width / state.zoom, height: view.height / state.zoom } : graph.getNode(parentId)!
  // A frame cuts off what sticks out of it, and the view's middle is seldom its own.
  const beside = (at: number, side: number, whole: number) =>
    Math.round(onPage ? at - side / 2 : Math.max(0, Math.min(at - side / 2, whole - side)))
  addArrivals(editor, label, () => arrivals.map((arrival, index) => {
    const scale = Math.min(1, room.width / arrival.width, room.height / arrival.height)
    const [width, height] = [arrival.width, arrival.height].map(side => Math.max(1, Math.round(side * scale))) as [number, number]
    const step = index * 24 / state.zoom
    return arrival.make(parentId, { x: beside(x + step, width, room.width), y: beside(y + step, height, room.height), width, height, layoutPositioning }).id
  }))
}

/** Adds a picture in the middle of the view, unless the page has changed meanwhile. */
export async function addPicture(editor: Editor, file: File, signal?: AbortSignal) {
  if (editor.state.editingTextId) editor.commitTextEdit()
  const stays = destination(editor)
  const middle = viewportCentre(editor)
  const picture = await readPicture(editor, file)
  if (await stays() && !signal?.aborted) addOnTop(editor, `Add picture ${file.name}`, [picture], middle)
}

// A copy inside another component is itself the source for that component's instances.
function clearFollowingDescriptions(graph: SceneGraph, original: SceneNode, component: SceneNode) {
  const sources = new Map<SceneNode, SceneNode | undefined>([[original, component]])
  for (const [picture, owner] of sources) {
    if (!owner) continue
    const path = owner === picture ? [] : picturePath(graph, picture)?.map(layer => layer.id)
    if (!path) continue
    const nestedFill = hasLayerOverride(graph, picture.id, 'fills')
    for (const instance of graph.getInstances(owner.id)) {
      const copy = resolveCopyPath(graph, instance, path)
      if (!copy || sources.has(copy)) continue
      // Import copies a nested fill override too. Only a separate choice on the outer instance protects it.
      if (hasLayerOverride(graph, copy.id, 'fills')) {
        if (!nestedFill || !samePictures(picture, copy)) continue
        if (hasInstanceOverride(instance.instanceOverrides, instance.id, copy.id, 'fills')) continue
      }
      graph.updateNode(copy.id, { pluginData: altTextData(graph, copy, {}, { inherited: true }) })
      sources.set(copy, graph.closest(copy.id, layer => layer.type === 'COMPONENT'))
    }
  }
}

// Where the characters of a text differ, the first one's style shows and a change reaches them all, as in Figma.
export function easySelection(editor: Editor, id: string) {
  const { graph } = editor
  const node = graph.getNode(id)
  if (!node || isLocked(editor, id)) return null
  const { fills, styleRuns } = node
  const shown = shownTextStyle(node) ?? node
  const { fontFamily, fontSize } = shown
  const solid = seenFills(graph, node, shown.fills).findLast(fill => fill.type === 'SOLID')
  const space = graph.documentColorSpace
  const picture = picturePaint(graph, node)

  // Keep the original target across file pickers, decoding, font loads and document changes.
  function current() {
    return editor.graph.getNode(id) === node && editor.state.selectedIds.size === 1 &&
      editor.state.selectedIds.has(id) && !isLocked(editor, id)
  }

  /** A change goes to every character, where the engine would change the picked ones alone while they are typed in. A text still empty takes it and stays open. */
  function endTyping() {
    const { editingTextId } = editor.state
    if (editingTextId && (editingTextId !== id || node!.text)) editor.commitTextEdit()
  }

  function commit(label: string, change: (node: SceneNode) => Partial<SceneNode>, followed: (field: string) => boolean) {
    if (!node || !current()) return
    endTyping()
    const changes = manualChanges(node, change(node), followed)
    const component = changes.pluginData && graph.closest(node.id, layer => layer.type === 'COMPONENT')
    if (component) {
      populateAllFigPages(graph)
      restoreInstanceAltText(graph)
    }
    editor.runTextEditStep(() => editor.recordEdit({ label, selection: 'keep' }, () => {
      if (component) clearFollowingDescriptions(graph, node, component)
      editor.updateNodeWithUndo(id, changes, label)
    }))
  }

  // Each stretch of characters keeps its weight and slant, as near as the new family has them.
  function inFamily(family: string, faces: FamilyFace[], text: SceneNode) {
    const nearest = (weight: number, slant: boolean) => {
      const face = nearestFamilyFace(faces, weight, slant)
      if (!face) return { fontWeight: weight, italic: slant }
      const { weight: fontWeight, italic, style } = face
      // Weight and slant alone would ask for Regular even when the file names its face Book.
      return style === standardStyleName(fontWeight, italic)
        ? { fontWeight, italic } : { fontWeight, italic, fontStyle: style }
    }
    const changes = editor.layerChanges(id, { fontFamily: family, fontStyle: null, fontVariations: [] })
    const styleRuns = changes.styleRuns?.map(run => {
      const { fontWeight, italic } = run.style
      if (fontWeight === undefined && italic === undefined) return run
      return { ...run, style: { ...run.style, ...nearest(fontWeight ?? text.fontWeight, italic ?? text.italic) } }
    })
    return { ...changes, ...nearest(text.fontWeight, text.italic), ...(styleRuns && { styleRuns }) }
  }

  return {
    isText: node.type === 'TEXT', fontFamily, fontSize,
    colour: solid && colorToSRGBHex(solid.color, space),
    canReplace: Boolean(picture),
    setSize(size: number) {
      if (size <= 0 || size === fontSize) return
      commit(`Font size ${size} px`, () => editor.layerChanges(id, { fontSize: size }), field => field === 'fontSize')
    },
    setColour(hex: string) {
      if (!solid || node.fills !== fills || node.styleRuns !== styleRuns) return
      const color = { ...convertColor(parseColor(hex), 'srgb', space), a: solid.color.a }
      const index = shown.fills.indexOf(solid)
      commit(`Colour ${colorToHex(parseColor(hex))}`, () =>
        editor.layerChanges(id, { fills: shown.fills.with(index, { ...solid, color }) }), field => field.startsWith(`fills/${index}/`))
    },
    async setFont(family: string, signal?: AbortSignal) {
      const stale = () => signal?.aborted || !current() || (shownTextStyle(node) ?? node).fontFamily !== fontFamily
      endTyping()
      const faces = await fontManager.familyFaces(family) ?? []
      await untilEditable(editor)
      if (stale()) return
      const needed = collectNodeFontFaces({ ...node, ...inFamily(family, faces, node) }).filter(face => face.family === family)
      const loaded = await Promise.all(needed.map(face => fontManager.loadFont(family, face.style)))
      await untilEditable(editor)
      if (stale()) return
      if (loaded.includes(null)) throw new Error(`Could not load ${family}`)
      commit(`Font ${family}`, text => inFamily(family, faces, text), field => /^font(Family|Style|Weight)$/.test(field))
    },
    async replacePicture(file: File, signal?: AbortSignal) {
      if (!picture) return
      const { bytes } = await readImage(file)
      await untilEditable(editor)
      if (signal?.aborted || !current() || node.fills !== fills) return
      const imageHash = editor.storeImage(bytes)
      const paint: Fill = picture.type === 'IMAGE' ? { ...picture, imageHash } : {
        ...stillFramePaint(imageHash), opacity: picture.opacity, blendMode: picture.blendMode,
      }
      const index = fills.indexOf(picture)
      commit(`Replace picture ${file.name}`, node => ({
        fills: fills.with(index, paint), pluginData: altTextData(graph, node, {}),
      }), field => field.startsWith(`fills/${index}/`))
    },
  }
}
