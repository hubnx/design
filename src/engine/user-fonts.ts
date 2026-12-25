import { computed, shallowRef } from 'vue'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { populateAllFigPages } from '@open-pencil/core/io/formats/fig'
import {
  collectGraphFontKeys, describeInstalledFace, documentFontStatus, fontManager, installedFaceStyles,
  isVariableFont, sfntFont, standardFace, type FamilyFace, type HostFontFamily,
} from '@open-pencil/core/text'
import type { SceneGraph } from '@open-pencil/scene-graph'
import { faceStyleKey, parseFontStyle } from '@open-pencil/scene-graph/font-style'
import { finish } from '../storage/browser-store.ts'
import { familyFaces, keepFontsOnOurSite, setFontFamilies, siteFonts } from './fonts.ts'

interface StoredFont extends HostFontFamily { style: string; file: Blob; variable?: boolean }
export class FontStorageError extends Error {}

async function fontTransaction(mode: IDBTransactionMode) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('hubnx-design-fonts', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('fonts')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const tx = db.transaction('fonts', mode)
  db.close()
  return tx
}

function loadKey({ weight, italic, style }: FamilyFace) {
  return faceStyleKey({ fontWeight: weight, italic, fontStyle: style })
}

function fontKey(family: string, style: string) { return `${family}|${style}` }

const files = new Map<string, StoredFont>()
const byStyle = new Map<string, Blob>()
export const userFontFamilies = shallowRef<string[]>([])
export const variableUserFamilies = shallowRef(new Set<string>())
export const computerFontFamilies = shallowRef<string[]>([])
export const localFonts = computed(() => [...new Set(siteFonts.concat(userFontFamilies.value, computerFontFamilies.value))])
const computerOnly = computed(() => new Set(computerFontFamilies.value.filter(family => !siteFonts.includes(family))))
let restoring: Promise<void> | undefined

function remember(fonts: StoredFont[]) {
  if (!fonts.length) return
  for (const font of fonts) files.set(fontKey(font.family, font.style), font)
  const all = [...files.values()]
  byStyle.clear()
  const variables = new Set<string>()
  for (const { family, faces, file, variable } of all) {
    // Older records listed multiple faces per file only for variable fonts.
    if (variable ?? faces.length > 1) variables.add(family)
    for (const face of faces) {
      if (parseFontStyle(face.style).italic === face.italic) byStyle.set(fontKey(family, face.style), file)
      byStyle.set(fontKey(family, loadKey(face)), file)
    }
  }
  setFontFamilies(all)
  variableUserFamilies.value = variables
  userFontFamilies.value = [...new Set(all.map(font => font.family))].sort()
}

function fileFor(family: string, style: string) {
  const key = fontKey(family, style)
  return files.get(key)?.file ?? byStyle.get(key)
}

// IndexedDB returns Blob handles. Read bytes only for the faces the design actually uses.
async function restore() {
  if (!globalThis.indexedDB) return
  const tx = await fontTransaction('readonly')
  const request = tx.objectStore('fonts').getAll()
  remember(await finish(tx, () => request.result))
}

export function restoreUserFonts() {
  if (!restoring) {
    keepFontsOnOurSite(undefined, async (family, style) => {
      await restoring
      return fileFor(family, style)?.arrayBuffer() ?? null
    })
    restoring = restore().catch(error => console.error('design.font.restore_failed', error))
  }
  return restoring
}

async function describe(data: ArrayBuffer) {
  const face = describeInstalledFace(data)
  if (face) {
    const faces = installedFaceStyles(face)
    // A first request after reload cannot borrow the axis from an already loaded instance.
    if (face.weightAxis) {
      const named = new Set(faces.map(loadKey))
      for (const candidate of familyFaces([{ weight: face.weightAxis, italic: face.italic }])) {
        if (!named.has(loadKey(candidate))) faces.push(candidate)
      }
    }
    return { family: face.family, style: loadKey(face), faces }
  }

  // WOFF 1 keeps its tables compressed. CanvasKit reads the family but exposes no style.
  const typeface = (await getCanvasKit()).Typeface.MakeFreeTypeFaceFromData(data)
  if (!typeface) throw new Error('Unreadable font')
  try {
    const family = typeface.getFamilyName().trim()
    if (!family) throw new Error('Unnamed font')
    return { family, style: 'Regular', faces: [standardFace(400, false)] }
  } finally {
    typeface.delete()
  }
}

export async function addUserFont(file: File): Promise<string> {
  const bytes = await file.arrayBuffer()
  if (typeof FontFace !== 'undefined') await new FontFace('Preview', bytes).load()
  const data = await sfntFont(bytes)
  const font = { ...await describe(data), file: new Blob([data]), variable: isVariableFont(data) }
  await restoreUserFonts()
  try {
    const tx = await fontTransaction('readwrite')
    tx.objectStore('fonts').put(font, fontKey(font.family, font.style))
    await finish(tx, () => undefined)
  } catch (cause) {
    throw new FontStorageError('Couldn’t save this font. Check browser storage and try again.', { cause })
  }
  await fontManager.markLoaded(font.family, font.style, data)
  remember([font])
  return font.family
}

export async function useComputerFonts() {
  const fonts = await fontManager.requestLocalFontAccess()
  if (!fonts.length) throw new Error(fontManager.localAccessState())
  computerFontFamilies.value = [...new Set(fonts.map(font => font.family))].sort()
}

export async function missingFonts(graph: SceneGraph, page: string) {
  const { issues } = documentFontStatus(graph, page)
  await Promise.all(issues.map(({ family, style }) => fontManager.loadFont(family, style)))
  return issues.filter(({ family, style }) => {
    const source = fontManager.loadedFontSource(family, style)
    return !source || source === 'stand-in'
  }).map(face => `${face.family} ${face.name}`)
}

export function figFontNotice(graph: SceneGraph) {
  if (!files.size && !computerOnly.value.size) return
  populateAllFigPages(graph)
  const names = new Set<string>()
  for (const [family, style] of collectGraphFontKeys(graph, [graph.rootId])) {
    if (fileFor(family, style) || computerOnly.value.has(family)) names.add(family)
  }
  if (names.size) return `The .fig names ${[...names].join(', ')}. Font files stay on this device because licences vary.`
}
