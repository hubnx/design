import type { Editor } from '@open-pencil/core'
import { DEFAULT_FONT_FAMILY } from '@open-pencil/core/constants'
import { collectNodeFontFaces, fontManager } from '@open-pencil/core/text'
import type { Fill, SceneNode } from '@open-pencil/scene-graph'
import { colorToHex, parseColor } from '@open-pencil/scene-graph/color'
import { isGradientFill } from '@open-pencil/scene-graph/gradient'
import { stillFramePaint } from '@open-pencil/scene-graph/paints'
import { imageHeader } from '@open-pencil/scene-graph/images'
import { fontCatalogue } from './font-catalogue.ts'

export const localFonts = [DEFAULT_FONT_FAMILY, ...Object.keys(fontCatalogue).sort()]
export const pictureTypes = ['image/png', 'image/jpeg', 'image/webp']

export function isLocked(editor: Editor, id: string) {
  return Boolean(editor.graph.closest(id, node => node.locked))
}

export function picturePaint(node: SceneNode) {
  const image = node.fills.find(fill => fill.visible && fill.type === 'IMAGE')
  if (image || (node.type !== 'RECTANGLE' && node.type !== 'ELLIPSE')) return image
  return node.fills.find(fill => fill.visible && isGradientFill(fill.type))
    ?? node.fills.find(fill => fill.visible && fill.type === 'SOLID')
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

export async function addPicture(editor: Editor, file: File) {
  if (!pictureTypes.includes(file.type)) throw new Error('Unsupported picture type')
  if (editor.state.editingTextId) editor.commitTextEdit()
  const { x, y } = viewportCentre(editor)
  if (!await editor.placeFiles([file], x, y)) throw new Error('Could not place picture')
}

// Easy edits the layer defaults. The engine's selection copy can show a single character's overrides.
export function easySelection(editor: Editor, id: string) {
  const node = editor.graph.getNode(id)
  if (!node || isLocked(editor, id)) return null
  const { fills, fontFamily, fontSize } = node
  const solid = fills.find(fill => fill.visible && fill.type === 'SOLID')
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
    colour: solid && colorToHex(solid.color),
    canReplace: Boolean(picture),
    setSize(size: number) {
      if (size > 0 && size !== fontSize) commit({ fontSize: size }, `Font size ${size} px`)
    },
    setColour(hex: string) {
      if (!solid) return
      const color = { ...parseColor(hex), a: solid.color.a }
      replacePaint(solid, { ...solid, color }, `Colour ${colorToHex(color)}`)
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
