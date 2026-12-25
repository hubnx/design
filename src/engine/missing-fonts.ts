import { resizedPathTextGlyphs, type Editor } from '@open-pencil/core'
import { DEFAULT_FONT_FAMILY } from '@open-pencil/core/constants'
import { populateAllFigPages } from '@open-pencil/core/io/formats/fig'
import {
  calibratePathTextLayout, documentFontStatus, fontManager, layoutPathTextFromAdvances,
  prepareTextFonts, sampleTextPath, textFontFace, type DocumentFontFaceStatus, type FontFaceRef,
} from '@open-pencil/core/text'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { copySources, recordInstanceOverride } from '@open-pencil/scene-graph/instances'
import { rangeFontStyle, styleDetachmentChanges } from '@open-pencil/scene-graph/shared-styles'
import { styleRunPieces, textLengthPixels } from '@open-pencil/scene-graph/text'
import { isLocked } from './easy.ts'
import { localFonts, missingFonts } from './user-fonts.ts'

export function availableFontFamilies() {
  return localFonts.value.toSorted()
}

function documentPageIds(graph: SceneGraph) {
  // openFigBytes initially populates only the first page. Other page IDs have no layers yet.
  populateAllFigPages(graph)
  return graph.getPages().map(page => page.id)
}

export async function findMissingFonts(graph: SceneGraph) {
  return byFamily(await missingFonts(graph, documentPageIds(graph)))
}

function byFamily(issues: DocumentFontFaceStatus[]) {
  const families = new Map<string, typeof issues>()
  for (const issue of issues) {
    const faces = families.get(issue.family) ?? []
    faces.push(issue)
    families.set(issue.family, faces)
  }
  return Array.from(families, ([family, faces]) => ({
    family,
    names: [...new Set(faces.map(face => face.name))],
    styles: [...new Set(faces.map(face => face.style))],
    nodeIds: [...new Set(faces.flatMap(face => face.nodeIds))],
    nodeNames: [...new Set(faces.flatMap(face => face.nodeNames))],
  }))
}

export async function replaceMissingFont(editor: Editor, fromFamily: string, toFamily: string, wanted?: () => boolean) {
  return applyReplacements(editor, new Map([[fromFamily, toFamily]]), `Replace font ${fromFamily}`, wanted)
}

// Replace all shares one history step and counts each layer once, even if it uses several families.
export async function replaceAllMissingFonts(editor: Editor, replacements: ReadonlyMap<string, string>, wanted?: () => boolean) {
  return applyReplacements(editor, replacements, 'Replace all missing fonts', wanted)
}

// The old face name belongs to the old family. Let the weight and slant pick the new face.
function fontChanges(node: SceneNode, replacement: (face: FontFaceRef) => string | undefined) {
  const changes: Partial<SceneNode> = {}
  const fontFamily = replacement(textFontFace(node))
  if (fontFamily) {
    changes.fontFamily = fontFamily
    changes.fontStyle = null
  }
  for (const [index, run] of node.styleRuns.entries()) {
    const family = replacement(textFontFace(node, run.style))
    if (family && family === fontFamily && !run.style.fontFamily && !run.style.fontStyle) continue
    // A different weight can inherit the family but still have an available face.
    if (!family && (!fontFamily || run.style.fontFamily)) continue
    const style = family
      ? { ...run.style, fontFamily: family, fontStyle: null }
      : { ...run.style, fontFamily: node.fontFamily }
    changes.styleRuns ??= [...node.styleRuns]
    changes.styleRuns[index] = { ...run, style }
  }
  // Include the style link the editor detaches so locked copies can override it too.
  return styleDetachmentChanges(node, changes)
}

function pathGlyphs(node: SceneNode) {
  const { textPathData: path, textPathBox: box, derivedTextGlyphs: glyphs } = node
  if (!path || !box || !glyphs?.length) return null
  if (!node.styleRuns.length) return resizedPathTextGlyphs(node, glyphs, box, box)
  // The engine shapes one face at a time. Walk the curve once with all the runs' advances.
  const layout = calibratePathTextLayout(glyphs, path, box)
  const curve = sampleTextPath(path, box)
  if (!layout || !curve) return null
  const toEnd = path.forward ? 1 - layout.anchor : layout.anchor
  let remaining = curve.closed ? curve.length : curve.length * toEnd
  // A start segment makes the engine clip each piece independently. Fit the combined run below.
  const textPathData = { ...path, startSegment: undefined }
  const sources = []
  pieces: for (const { start, end, style } of styleRunPieces(node.styleRuns, node.text.length)) {
    const text = node.text.slice(start, end)
    // The engine skips blank strings. A trailing mark lets it measure the spaces in their own face.
    const blank = !text.trim()
    const part = {
      ...node, ...style, textPathData, fontStyle: rangeFontStyle(node, style ?? {}),
      text: blank ? text + '.' : text,
    }
    // prepareTextFonts loads the default face for unresolved runs. Keep the requested family on the layer.
    const face = textFontFace(part)
    if (!fontManager.loadedFontSource(face.family, face.style)) {
      part.fontFamily = DEFAULT_FONT_FAMILY
      part.fontStyle = null
    }
    const shaped = resizedPathTextGlyphs(part, [glyphs[0]!], box, box)
    if (!shaped) throw new Error('Cannot reshape path text')
    if (blank) shaped.pop()
    const spacing = textLengthPixels(part.letterSpacing, part.fontSize)
    for (const glyph of shaped) {
      if (sources.length && glyph.advance! - spacing > remaining) break pieces
      remaining -= glyph.advance!
      sources.push({ ...glyph, advance: glyph.advance! / glyph.fontSize })
    }
  }
  const offset = layout.offsets.reduce((sum, value) => sum + value, 0) / layout.offsets.length
  return layoutPathTextFromAdvances(path, box, layout.anchor, offset, sources)
}

function replaceOnPath(graph: SceneGraph, next: SceneNode, changes: Partial<SceneNode>) {
  const reflowed = pathGlyphs(next)
  graph.updateNode(next.id, { ...changes, derivedTextGlyphs: reflowed ?? next.derivedTextGlyphs })
  // Marking strokeGeometry edited would also discard the .fig vector blob that holds the path.
  if (reflowed && next.strokeGeometry.length) {
    graph.preserveSourceMetadataDuring(() => graph.updateNode(next.id, { strokeGeometry: [] }))
  }
}

async function applyReplacements(editor: Editor, replacements: ReadonlyMap<string, string>, label: string, wanted?: () => boolean) {
  const { graph } = editor
  const edits = new Map<string, Partial<SceneNode>>()
  let skippedLocked = 0
  const previews: SceneNode[] = []
  editor.flushComponentSync()
  const { issues } = documentFontStatus(graph, documentPageIds(graph))
  const affected = byFamily(issues.filter(face => replacements.has(face.family)))
  const missing = new Map(affected.map(row => [row.family, new Set(row.styles)]))
  const replacement = ({ family, style }: FontFaceRef) =>
    missing.get(family)?.has(style) ? replacements.get(family) : undefined
  for (const id of new Set(affected.flatMap(row => row.nodeIds))) {
    const node = graph.getNode(id)!
    if (isLocked(editor, id)) {
      skippedLocked++
      continue
    }
    const changes = fontChanges(node, replacement)
    edits.set(id, changes)
    previews.push({ ...node, ...changes })
  }
  if (!edits.size) return { updatedNodes: 0, skippedLocked }

  // Both path reflow and auto-sizing measure synchronously during the edit.
  const version = editor.state.sceneVersion
  const targets = new Set(replacements.values())
  await prepareTextFonts(previews, {
    async loadFont(family, style, characters) {
      const loaded = await fontManager.loadFont(family, style, characters)
      if (!loaded && targets.has(family)) throw new Error('Replacement font unavailable')
      return loaded
    },
  })
  if (editor.graph !== graph || wanted?.() === false) return { updatedNodes: 0, skippedLocked }
  if (editor.state.sceneVersion !== version) throw new Error('The design changed while loading fonts')

  function sourceEdit(node: SceneNode) {
    for (const id of copySources(graph, node)) {
      const change = edits.get(id)
      if (change) return change
    }
  }

  if (editor.state.editingTextId) editor.commitTextEdit()
  editor.recordEdit({ label, selection: 'restore', ownStep: true }, () => {
    // A locked copy can use a working weight and still inherit the family from a missing face.
    for (const node of graph.getAllNodes()) {
      if (node.type !== 'TEXT' || !isLocked(editor, node.id)) continue
      const change = sourceEdit(node)
      if (change) recordInstanceOverride(graph, node.id, Object.keys(change))
    }
    for (const node of previews) {
      const changes = edits.get(node.id)!
      if (node.textPathData) replaceOnPath(graph, node, changes)
      // A copy changing with its source must still follow future edits to that source.
      else if (sourceEdit(node)) editor.updateTextEditNode(node.id, changes)
      else editor.updateNode(node.id, changes)
    }
  })
  return { updatedNodes: edits.size, skippedLocked }
}
