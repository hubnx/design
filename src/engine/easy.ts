import { TOOL_SHORTCUTS, type Editor } from '@open-pencil/core'
import { DEFAULT_FONT_FAMILY } from '@open-pencil/core/constants'
import { collectNodeFontFaces, fontManager, nearestFamilyFace, shownTextStyle, type FamilyFace } from '@open-pencil/core/text'
import type { Color, Fill, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { colorToHex, colorToSRGBHex, convertColor, parseColor, readableForeground } from '@open-pencil/scene-graph/color'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import { isGradientFill } from '@open-pencil/scene-graph/gradient'
import { isPointInNode } from '@open-pencil/scene-graph/hit-test'
import { imageHeader } from '@open-pencil/scene-graph/images'
import Matrix from '@open-pencil/scene-graph/matrix'
import { paintShows, stillFramePaint } from '@open-pencil/scene-graph/paints'
import { EDITOR_COMMAND_METADATA, editorCommandShortcuts, type EditorCommandId } from '@open-pencil/vue/editor/commands'
import { fontCatalogue } from './font-catalogue.ts'
import { pictureCovers } from './picture-cover.ts'

export const localFonts = [DEFAULT_FONT_FAMILY, ...Object.keys(fontCatalogue).sort()]
export const pictureTypes = ['image/png', 'image/jpeg', 'image/webp']

export function isLocked(editor: Editor, id: string) {
  return Boolean(editor.graph.closest(id, node => node.locked))
}

// The keys that change, move or remove what is selected: the engine reads no lock for them.
export const layerKeys = [
  ...(Object.keys(EDITOR_COMMAND_METADATA) as EditorCommandId[])
    .filter(id => /^selection\.(?!select|toggleLock|goTo)/.test(id)).flatMap(id => editorCommandShortcuts(id)),
  ...['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'Delete', 'Alt+Delete'] as const,
]

/** Keys of the tools Easy view doesn't show: a stray one would make the next click draw into the design. */
export const hiddenToolKeys = (Object.keys(TOOL_SHORTCUTS) as (keyof typeof TOOL_SHORTCUTS)[])
  .filter(key => !['SELECT', 'HAND', 'TEXT'].includes(TOOL_SHORTCUTS[key]))

/** Leaves the locked layers out of a selection before a key changes it. True when it held nothing else. */
export function skipLocked(editor: Editor) {
  const ids = [...editor.state.selectedIds]
  const free = ids.filter(id => !isLocked(editor, id))
  if (free.length && free.length < ids.length) editor.select(free)
  return ids.length > 0 && !free.length
}

function covers(fill: Fill, node: SceneNode, { images }: SceneGraph) {
  if (fill.opacity < 1 || (fill.blendMode && fill.blendMode !== 'NORMAL')) return false
  if (fill.type === 'SOLID') return fill.color.a >= 1
  if (fill.type === 'IMAGE') return pictureCovers(fill, node, images.get(fill.imageHash ?? ''))
  return Boolean(fill.gradientStops?.every(stop => stop.color.a >= 1))
}

// Fills paint first to last: only those from the topmost covering one up can be seen, and none where the parts of a
// drawing carry fills of their own.
function seenFills(graph: SceneGraph, node: SceneNode, fills = node.fills) {
  if (node.vectorNetwork?.regions.some(region => region.fills || region.fillStyleId)) return []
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
  let design: SceneNode | undefined
  let layer = graph.hitTestDropTarget(point.x, point.y, added, page) ?? undefined
  while (layer && layer.id !== page) {
    if (layer.type !== 'SECTION') design = layer
    layer = graph.getNode(layer.parentId ?? '')
  }
  const toDesign = design?.type === 'FRAME' && !isLocked(editor, design.id) && Matrix.invert(getWorldMatrix(design, graph))
  if (!design || !toDesign) return { ...point, parentId: page, layoutPositioning: 'AUTO' as const }
  const layoutPositioning = design.layoutMode === 'NONE' ? 'AUTO' as const : 'ABSOLUTE' as const
  return { ...Matrix.mapPoint(toDesign, point), parentId: design.id, layoutPositioning }
}

/** The colour a person sees at a point of the page in a layer and what it holds, looking through words. Null for a picture, whose colour can't be told. */
function colourAt(graph: SceneGraph, layer: SceneNode, point: { x: number; y: number }): Pick<Color, 'r' | 'g' | 'b'> | null | undefined {
  if (!layer.visible || layer.opacity <= 0.5 || layer.type === 'TEXT' || !isPointInNode(graph, layer.id, point.x, point.y)) return
  for (const child of graph.getChildren(layer.id).toReversed()) {
    const colour = colourAt(graph, child, point)
    if (colour !== undefined) return colour
  }
  const paint = seenFills(graph, layer).at(-1)
  if (!paint) return
  if (paint.type !== 'SOLID' && !isGradientFill(paint.type)) return null
  const colours = (paint.type === 'SOLID' ? [paint.color] : (paint.gradientStops ?? []).map(stop => stop.color))
    .filter(({ a }) => a * paint.opacity > 0.5)
  const mean = (part: 'r' | 'g' | 'b') => colours.reduce((sum, colour) => sum + colour[part], 0) / colours.length
  if (colours.length) return { r: mean('r'), g: mean('g'), b: mean('b') }
}

/** How words added to a design start: large enough to be read with all of it in view, and black or white by what is behind them. */
export function startingStyle({ graph }: Editor, parentId: string, point: { x: number; y: number }): Partial<SceneNode> {
  const design = graph.getNode(parentId)
  if (design?.type !== 'FRAME') return {}
  const behind = colourAt(graph, design, point)
  return {
    fontSize: Math.max(12, Math.round(Math.min(design.width, design.height) / 18)),
    ...behind && { fills: [{ type: 'SOLID', color: readableForeground(behind), opacity: 1, visible: true }] },
  }
}

/** Resolves once the design may change: a save, or a file being opened, holds it still for a moment. */
export function untilEditable(editor: Editor) {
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

async function readPicture(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const header = imageHeader(bytes)
  if (!header || !pictureTypes.includes(header.type)) throw new Error('Expected a PNG, JPEG or WebP')
  const bitmap = await createImageBitmap(file)
  const { width, height } = bitmap
  bitmap.close()
  return { bytes, width, height }
}

/** Adds a picture round a point, or in the middle of the view, small enough to be seen whole, unless the page has changed meanwhile. */
export async function addPicture(editor: Editor, file: File, signal?: AbortSignal, middle = viewportCentre(editor)) {
  if (editor.state.editingTextId) editor.commitTextEdit()
  const { graph, state } = editor
  const page = state.currentPageId
  const picture = await readPicture(file)
  await untilEditable(editor)
  if (signal?.aborted || editor.graph !== graph || state.currentPageId !== page) return
  const { parentId, x, y, layoutPositioning } = placeAt(editor, middle)
  const view = editor.getViewportSize()
  const room = parentId === page ? { width: view.width / state.zoom, height: view.height / state.zoom } : graph.getNode(parentId)!
  const scale = Math.min(1, room.width / picture.width, room.height / picture.height)
  const [width, height] = [picture.width, picture.height].map(side => Math.max(1, Math.round(side * scale))) as [number, number]
  editor.recordEdit({ label: `Add picture ${file.name}`, selection: 'restore' }, () => {
    const node = graph.createNode('RECTANGLE', parentId, {
      name: file.name.replace(/\.[^.]+$/, '') || file.name, x: Math.round(x - width / 2), y: Math.round(y - height / 2), width, height,
      fills: [stillFramePaint(editor.storeImage(picture.bytes))], layoutPositioning,
    })
    if (!state.editingTextId && !state.penState && !state.nodeEditState) editor.select([node.id])
  })
  editor.requestRender()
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

  /** One Undo step. A value set by hand leaves the variable it followed, which would undo it when the file is opened. */
  function commit(label: string, change: (node: SceneNode) => Partial<SceneNode>, followed: (field: string) => boolean) {
    if (!node || !current()) return
    if (editor.state.editingTextId) editor.commitTextEdit()
    const changes = change(node)
    const follows = (bound: Record<string, string> = {}) => Object.keys(bound).some(followed)
    const free = (bound: Record<string, string>) => Object.fromEntries(Object.entries(bound).filter(([field]) => !followed(field)))
    if (follows(node.boundVariables)) changes.boundVariables = free(node.boundVariables)
    const runs = changes.styleRuns ?? node.styleRuns
    if (runs.some(run => follows(run.style.boundVariables))) {
      changes.styleRuns = runs.map(run => run.style.boundVariables
        ? { ...run, style: { ...run.style, boundVariables: free(run.style.boundVariables) } } : run)
    }
    editor.updateNodeWithUndo(id, changes, label)
  }

  // Each stretch of characters keeps its weight and slant, as near as the new family has them.
  function inFamily(family: string, faces: FamilyFace[], text: SceneNode) {
    const nearest = (weight: number, slant: boolean) => {
      const { weight: fontWeight, italic } = nearestFamilyFace(faces, weight, slant) ?? { weight, italic: slant }
      return { fontWeight, italic }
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
      const { bytes } = await readPicture(file)
      await untilEditable(editor)
      if (signal?.aborted || !current() || node.fills !== fills) return
      const imageHash = editor.storeImage(bytes)
      const paint: Fill = picture.type === 'IMAGE' ? { ...picture, imageHash } : {
        ...stillFramePaint(imageHash), opacity: picture.opacity, blendMode: picture.blendMode,
      }
      const index = fills.indexOf(picture)
      commit(`Replace picture ${file.name}`, () => ({ fills: fills.with(index, paint) }), field => field.startsWith(`fills/${index}/`))
    },
  }
}
