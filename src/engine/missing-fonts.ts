import { resizedPathTextGlyphs, type Editor } from '@open-pencil/core'
import { populateAllFigPages } from '@open-pencil/core/io/formats/fig'
import { fontManager, prepareGraphFonts, prepareTextFonts } from '@open-pencil/core/text'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { copySources, recordInstanceOverride } from '@open-pencil/scene-graph/instances'
import { isLocked, localFonts } from './easy.ts'

export function availableFontFamilies() {
  return localFonts.toSorted()
}

function documentPages(graph: SceneGraph) {
  // openFigBytes initially populates only the first page. Other page IDs have no layers yet.
  populateAllFigPages(graph)
  return graph.getPages()
}

export async function findMissingFonts(graph: SceneGraph) {
  const { issues } = await prepareGraphFonts(graph, documentPages(graph).map(page => page.id))
  const families = new Map<string, typeof issues>()
  for (const issue of issues) {
    if (issue.status === 'available') continue
    const faces = families.get(issue.family) ?? []
    faces.push(issue)
    families.set(issue.family, faces)
  }
  return Array.from(families, ([family, faces]) => ({
    family,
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
function fontChanges(node: SceneNode, replacements: ReadonlyMap<string, string>) {
  const changes: Partial<SceneNode> = {}
  const fontFamily = replacements.get(node.fontFamily)
  if (fontFamily) {
    changes.fontFamily = fontFamily
    changes.fontStyle = null
  }
  for (const [index, run] of node.styleRuns.entries()) {
    const family = run.style.fontFamily && replacements.get(run.style.fontFamily)
    if (!family) continue
    changes.styleRuns ??= [...node.styleRuns]
    changes.styleRuns[index] = { ...run, style: { ...run.style, fontFamily: family, fontStyle: null } }
  }
  return changes
}

function replaceOnPath(graph: SceneGraph, next: SceneNode, changes: Partial<SceneNode>) {
  const { textPathBox: box, derivedTextGlyphs: glyphs } = next
  // The engine shapes a whole path in one face. Keep the imported outlines for a run-only edit.
  const reflowed = changes.fontFamily && box && glyphs ? resizedPathTextGlyphs(next, glyphs, box, box) : null
  graph.updateNode(next.id, { ...changes, derivedTextGlyphs: reflowed ?? glyphs })
  // Marking strokeGeometry edited would also discard the .fig vector blob that holds the path.
  if (reflowed && next.strokeGeometry.length) {
    graph.preserveSourceMetadataDuring(() => graph.updateNode(next.id, { strokeGeometry: [] }))
  }
}

async function applyReplacements(editor: Editor, replacements: ReadonlyMap<string, string>, label: string, wanted?: () => boolean) {
  const { graph } = editor
  const edits = new Map<string, Partial<SceneNode>>()
  const locked: SceneNode[] = []
  const previews: SceneNode[] = []
  editor.flushComponentSync()
  for (const page of documentPages(graph)) {
    for (const { node } of graph.flattenTree(page.id)) {
      if (node.type !== 'TEXT') continue
      const changes = fontChanges(node, replacements)
      if (!changes.fontFamily && !changes.styleRuns) continue
      if (isLocked(editor, node.id)) {
        locked.push(node)
        continue
      }
      edits.set(node.id, changes)
      previews.push({ ...node, ...changes })
    }
  }
  const skippedLocked = locked.length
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
    // Sync runs after the edit and again on redo. Protect only fields the source would replace.
    for (const node of locked) {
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
