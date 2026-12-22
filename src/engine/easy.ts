import type { Editor } from '@open-pencil/core'
import { DEFAULT_FONT_FAMILY } from '@open-pencil/core/constants'
import { collectNodeFontFaces, fontManager } from '@open-pencil/core/text'
import type { Fill, SceneNode } from '@open-pencil/scene-graph'
import { colorToHex, colorToSRGBHex, convertColor, parseColor } from '@open-pencil/scene-graph/color'
import { isGradientFill } from '@open-pencil/scene-graph/gradient'
import { paintShows, stillFramePaint } from '@open-pencil/scene-graph/paints'
import { imageHeader } from '@open-pencil/scene-graph/images'
import { fontCatalogue } from './font-catalogue.ts'

export const localFonts = [DEFAULT_FONT_FAMILY, ...Object.keys(fontCatalogue).sort()]
export const pictureTypes = ['image/png', 'image/jpeg', 'image/webp']

export function isLocked(editor: Editor, id: string) {
  return Boolean(editor.graph.closest(id, node => node.locked))
}

// Whether a fill hides every fill under it. A photo is taken to have no holes.
function covers(fill: Fill) {
  if (fill.opacity < 1 || (fill.blendMode && fill.blendMode !== 'NORMAL')) return false
  if (fill.type === 'SOLID') return fill.color.a >= 1
  if (fill.type === 'IMAGE') return fill.imageScaleMode === 'FILL'
  return Boolean(fill.gradientStops?.every(stop => stop.color.a >= 1))
}

// Fills paint first to last: only those from the topmost covering one up can be seen.
function seenFills({ fills }: SceneNode) {
  const shown = fills.filter(paintShows)
  return shown.slice(Math.max(0, shown.findLastIndex(covers)))
}

export function picturePaint(node: SceneNode) {
  const seen = seenFills(node)
  const image = seen.findLast(fill => fill.type === 'IMAGE')
  if (image || (node.type !== 'RECTANGLE' && node.type !== 'ELLIPSE')) return image
  return seen.findLast(fill => isGradientFill(fill.type)) ?? seen.findLast(fill => fill.type === 'SOLID')
}

export function viewportCentre(editor: Editor) {
  const { width, height } = editor.getViewportSize()
  return editor.screenToCanvas(width / 2, height / 2)
}

async function readPicture(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const header = imageHeader(bytes)
  if (!header || !pictureTypes.includes(header.type)) throw new Error('Expected a PNG, JPEG or WebP')
  return bytes
}

export async function addPicture(editor: Editor, file: File, signal?: AbortSignal) {
  if (!pictureTypes.includes(file.type)) throw new Error('Unsupported picture type')
  if (editor.state.editingTextId) editor.commitTextEdit()
  const { x, y } = viewportCentre(editor)
  const { graph } = editor
  const page = editor.state.currentPageId
  const stale = () => signal?.aborted || editor.graph !== graph || editor.state.currentPageId !== page
  // The engine places into whatever is open once the bytes arrive, so a late read has to stop there.
  const guarded = new File([file], file.name, { type: file.type })
  guarded.arrayBuffer = async () => {
    const bytes = await file.arrayBuffer()
    if (stale()) throw new DOMException('Picture no longer wanted', 'AbortError')
    return bytes
  }
  try {
    if (!await editor.placeFiles([guarded], x, y)) throw new Error('Could not place picture')
  } catch (error) {
    if (!stale()) throw error
  }
}

// Easy edits the layer defaults. The engine's selection copy can show a single character's overrides.
export function easySelection(editor: Editor, id: string) {
  const node = editor.graph.getNode(id)
  if (!node || isLocked(editor, id)) return null
  const { fills, fontFamily, fontSize } = node
  const solid = seenFills(node).findLast(fill => fill.type === 'SOLID')
  const space = editor.graph.documentColorSpace
  const picture = picturePaint(node)

  // Keep the original target across file pickers, decoding, font loads and document changes.
  function current() {
    return editor.graph.getNode(id) === node && editor.state.selectedIds.size === 1 &&
      editor.state.selectedIds.has(id) && !isLocked(editor, id)
  }

  function commit(changes: Partial<SceneNode>, label: string) {
    if (!current()) return
    if (editor.state.editingTextId) editor.commitTextEdit()
    editor.updateNodeWithUndo(id, changes, label)
  }

  function replacePaint(before: Fill, after: Fill, label: string) {
    if (node?.fills === fills) commit({ fills: fills.with(fills.indexOf(before), after) }, label)
  }

  return {
    isText: node.type === 'TEXT', fontFamily, fontSize,
    colour: solid && colorToSRGBHex(solid.color, space),
    canReplace: Boolean(picture),
    setSize(size: number) {
      if (size > 0 && size !== fontSize) commit({ fontSize: size }, `Font size ${size} px`)
    },
    setColour(hex: string) {
      if (!solid) return
      const color = { ...convertColor(parseColor(hex), 'srgb', space), a: solid.color.a }
      replacePaint(solid, { ...solid, color }, `Colour ${colorToHex(parseColor(hex))}`)
    },
    async setFont(family: string, signal?: AbortSignal) {
      const changes = { fontFamily: family, fontStyle: null }
      const faces = collectNodeFontFaces({ ...node, ...changes }).filter(face => face.family === family)
      const loaded = await Promise.all(faces.map(face => fontManager.loadFont(family, face.style)))
      if (signal?.aborted || !current() || node.fontFamily !== fontFamily) return
      if (loaded.includes(null)) throw new Error(`Could not load ${family}`)
      commit(changes, `Font ${family}`)
    },
    async replacePicture(file: File, signal?: AbortSignal) {
      if (!picture) return
      const bytes = await readPicture(file)
      const bitmap = await createImageBitmap(file)
      bitmap.close()
      if (signal?.aborted || !current() || node.fills !== fills) return
      const imageHash = editor.storeImage(bytes)
      const paint: Fill = picture.type === 'IMAGE' ? { ...picture, imageHash } : {
        ...stillFramePaint(imageHash), opacity: picture.opacity, blendMode: picture.blendMode,
      }
      replacePaint(picture, paint, `Replace picture ${file.name}`)
    },
  }
}
