import type { Editor } from '@open-pencil/core'
import { populateAllFigPages } from '@open-pencil/core/io/formats/fig'
import { fontManager, prepareTextFonts } from '@open-pencil/core/text'
import type { SceneGraph } from '@open-pencil/scene-graph'
import { lineStepPixels, percentLength } from '@open-pencil/scene-graph/text'
import { computed } from 'vue'
import { catalogueFaces } from './font-catalogue.ts'
import { destination, isLocked } from './easy.ts'
import { localFonts, variableUserFamilies } from './user-fonts.ts'

export type FontFilter = 'all' | 'in-file' | 'popular' | 'variable'

const popular = new Set(['Inter', 'Poppins', 'Montserrat', 'DM Sans', 'Playfair Display', 'Bebas Neue'])
const families = computed(() => localFonts.value.toSorted().map(family => ({
  family,
  popular: popular.has(family),
  isVariable: family === 'Inter' || variableUserFamilies.value.has(family) ||
    catalogueFaces(family).some(face => typeof face.weight !== 'number'),
})))

function familiesInFile(graph: SceneGraph) {
  populateAllFigPages(graph)
  const used = new Set<string>()
  for (const node of graph.getAllNodes()) {
    if (node.type !== 'TEXT') continue
    used.add(node.fontFamily)
    for (const { style } of node.styleRuns) if (style.fontFamily) used.add(style.fontFamily)
  }
  return used
}

type FontFamily = typeof families.value[number] & { inFile: boolean }

export function searchFontFamilies(fonts: FontFamily[], query = '') {
  const term = query.trim().toLowerCase()
  if (!term) return fonts
  return fonts.filter(font => font.family.toLowerCase().includes(term))
}

export function listFontFamilies(graph: SceneGraph, { filter, query }: { filter: FontFilter; query?: string }) {
  // The picker only needs file usage for one chip. Scan once on the first read of inFile.
  let used: Set<string> | undefined
  const fonts = families.value.map(font => ({
    ...font,
    get inFile() { return (used ??= familiesInFile(graph)).has(font.family) },
  }))
  return searchFontFamilies(fonts, query).filter(font => {
    switch (filter) {
      case 'all': return true
      case 'in-file': return font.inFile
      case 'popular': return font.popular
      case 'variable': return font.isVariable
    }
  })
}

function font(family: string, size: number, weight: number) {
  return { family, size, weight }
}

export const FONT_PAIRINGS = [
  { id: 'editorial', name: 'Editorial', heading: font('Playfair Display', 64, 700), body: font('Lora', 24, 400) },
  { id: 'modern-launch', name: 'Modern launch', heading: font('Space Grotesk', 64, 700), body: font('DM Sans', 24, 400) },
  { id: 'bold-poster', name: 'Bold poster', heading: font('Montserrat', 64, 800), body: font('Inter', 24, 400) },
  { id: 'friendly-shop', name: 'Friendly shop', heading: font('Poppins', 60, 700), body: font('DM Sans', 24, 400) },
  { id: 'tall-thumbnail', name: 'Tall thumbnail', heading: font('Bebas Neue', 84, 400), body: font('Inter', 24, 600) },
  { id: 'handwritten-note', name: 'Handwritten note', heading: font('Caveat', 68, 700), body: font('Lora', 24, 400) },
] as const

type PairingId = typeof FONT_PAIRINGS[number]['id']

function findPairing(id: PairingId) {
  return FONT_PAIRINGS.find(pair => pair.id === id)!
}

export function insertFontPairing(editor: Editor, pairingId: PairingId) {
  const pairing = findPairing(pairingId)
  editor.commitTextEdit()
  editor.setTool('SELECT')
  const { width, height } = editor.getViewportSize()
  const centre = editor.screenToCanvas(width / 2, height / 2)
  return editor.recordEdit({ label: `Add ${pairing.name} pairing`, selection: 'restore' }, () => {
    const frame = editor.graph.createNode('FRAME', editor.state.currentPageId, {
      name: pairing.name, layoutMode: 'VERTICAL', itemSpacing: 12, fills: [],
      primaryAxisSizing: 'HUG', counterAxisSizing: 'HUG',
    })
    function addText(text: string, { family, size, weight }: ReturnType<typeof font>) {
      // Reserve the first line while its font loads so the frame stays centred.
      const lineHeight = percentLength(125)
      const id = editor.createShape('TEXT', 0, 0, 480, lineStepPixels(lineHeight, size)!, frame.id, text)
      editor.updateNode(id, {
        text, fontFamily: family, fontSize: size, fontWeight: weight, textAlignHorizontal: 'CENTER',
        textAutoResize: 'HEIGHT', lineHeight,
      })
    }
    addText('Heading', pairing.heading)
    addText('Add your body text here', pairing.body)
    editor.graph.updateNode(frame.id, { x: centre.x - frame.width / 2, y: centre.y - frame.height / 2 })
    editor.select([frame.id])
    return frame.id
  })
}

export function unlockedFrameTexts(editor: Editor, frameId: string) {
  return editor.graph.flattenTree(frameId).map(({ node }) => node)
    .filter(node => node.type === 'TEXT' && !isLocked(editor, node.id))
}

export async function applyFontPairingToFrame(editor: Editor, frameId: string, pairingId: PairingId, signal?: AbortSignal) {
  const pairing = findPairing(pairingId)
  editor.commitTextEdit()
  const stays = destination(editor)
  const texts = unlockedFrameTexts(editor, frameId)
  if (!texts.length) return
  // Layer names vary across templates and user designs. Group near-equal headline sizes together.
  const threshold = texts.reduce((max, node) => Math.max(max, node.fontSize), 0) * 0.75
  const edits = texts.map(node => {
    const { fontSize, fontWeight, italic, fontFamily, styleRuns, text } = node
    const family = fontSize >= threshold ? pairing.heading.family : pairing.body.family
    const changes = editor.layerChanges(node.id, { fontFamily: family, fontStyle: null, fontVariations: [] })
    const unchanged = () => node.fontSize === fontSize && node.fontWeight === fontWeight && node.italic === italic &&
      node.fontFamily === fontFamily && node.styleRuns === styleRuns && node.text === text
    return { node, changes, unchanged }
  })

  // OpenPencil rebuilds path glyphs and records auto-sized bounds synchronously during updateNode.
  await prepareTextFonts(edits.map(({ node, changes }) => ({ ...node, ...changes })), {
    async loadFont(family, style) {
      if (!await fontManager.loadFont(family, style)) throw new Error('Font unavailable')
    },
  })
  if (!await stays() || signal?.aborted) return
  const current = unlockedFrameTexts(editor, frameId)
  if (current.length !== edits.length || edits.some(({ node, unchanged }, i) => current[i] !== node || !unchanged())) return
  editor.recordEdit({ label: 'Apply font pairing', selection: 'keep' }, () => {
    for (const { node, changes } of edits) editor.updateNode(node.id, changes)
  })
  editor.requestRender()
}
