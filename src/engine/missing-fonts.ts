import type { Editor } from '@open-pencil/core'
import { populateAllFigPages } from '@open-pencil/core/io/formats/fig'
import { computeAllLayouts } from '@open-pencil/core/layout'
import { prepareGraphFonts } from '@open-pencil/core/text'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { fontCatalogue } from './font-catalogue.ts'

export function availableFontFamilies() {
  return ['Inter', ...Object.keys(fontCatalogue)].sort()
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

export async function replaceMissingFont(editor: Editor, fromFamily: string, toFamily: string) {
  return applyReplacements(editor, new Map([[fromFamily, toFamily]]), `Replace font ${fromFamily}`)
}

// Replace all shares one history step and counts each layer once, even if it uses several families.
export async function replaceAllMissingFonts(editor: Editor, replacements: ReadonlyMap<string, string>) {
  return applyReplacements(editor, replacements, 'Replace all missing fonts')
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

async function applyReplacements(editor: Editor, replacements: ReadonlyMap<string, string>, label: string) {
  const { graph } = editor
  const pages = documentPages(graph)
  const changed: string[] = []
  const touchedPages = new Set<string>()
  let skippedLocked = 0
  editor.recordEdit({ label, selection: 'restore' }, () => {
    for (const page of pages) {
      for (const { node } of graph.flattenTree(page.id)) {
        if (node.type !== 'TEXT') continue
        const changes = fontChanges(node, replacements)
        if (!changes.fontFamily && !changes.styleRuns) continue
        if (graph.closest(node.id, layer => layer.locked)) {
          skippedLocked++
          continue
        }
        graph.updateNode(node.id, changes)
        changed.push(node.id)
        touchedPages.add(page.id)
      }
    }
  })
  await prepareGraphFonts(graph, changed)
  for (const pageId of touchedPages) computeAllLayouts(graph, pageId)
  editor.requestRender()
  return { updatedNodes: changed.length, skippedLocked }
}
