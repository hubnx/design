import type { Editor } from '@open-pencil/core'
import { populateAllFigPages } from '@open-pencil/core/io/formats/fig'
import { adjustRunsForDelete, getStyleAt, insertRunsWithStyle } from '@open-pencil/core/text'
import type { SceneGraph } from '@open-pencil/scene-graph'
import { copySources, recordInstanceOverride } from '@open-pencil/scene-graph/instances'
import { isLocked } from './easy.ts'
import { openPage } from './pages.ts'

export interface TextMatch {
  pageId: string
  nodeId: string
  nodeName: string
  start: number
  end: number
  locked: boolean
}

type FindOptions = { pageId?: string; matchCase?: boolean; wholeWord?: boolean }

export function findTextMatches(graph: SceneGraph, query: string, options: FindOptions = {}): TextMatch[] {
  if (!query) return []
  const literal = RegExp.escape(query)
  const pattern = options.wholeWord ? String.raw`(?<![\p{L}\p{N}_])${literal}(?![\p{L}\p{N}_])` : literal
  const search = new RegExp(pattern, options.matchCase ? 'gu' : 'giu')
  const matches: TextMatch[] = []
  if (!options.pageId) populateAllFigPages(graph)
  const pages = options.pageId ? [options.pageId] : graph.getPages().map(page => page.id)
  for (const pageId of pages) {
    for (const { node } of graph.flattenTree(pageId)) {
      if (node.type !== 'TEXT' || graph.closest(node.id, layer => !layer.visible)) continue
      const locked = isLocked({ graph }, node.id)
      for (const match of node.text.matchAll(search)) {
        matches.push({ pageId, nodeId: node.id, nodeName: node.name, locked,
          start: match.index, end: match.index + match[0].length })
      }
    }
  }
  return matches
}

// Returning to the page already on screen must also supersede a switch in flight.
const pending = new WeakMap<Editor, symbol>()

export async function focusTextMatch(editor: Editor, match?: TextMatch) {
  pending.delete(editor)
  if (!match) return
  if (editor.state.currentPageId !== match.pageId) {
    const request = Symbol()
    pending.set(editor, request)
    const wanted = () => pending.get(editor) === request
    await openPage(editor, match.pageId, wanted)
    if (!wanted() || editor.state.currentPageId !== match.pageId) return
  }
  editor.select([match.nodeId])
  editor.zoomToSelection()
}

export function replaceTextMatches(editor: Editor, matches: TextMatch[], replacement: string, label: string) {
  editor.commitTextEdit()
  let replaced = 0
  let skippedLocked = 0
  const { graph } = editor
  const targets = Map.groupBy(matches, match => match.nodeId)
  const componentText = new Set<string>()
  for (const [id, ranges] of targets) {
    if (ranges[0]!.locked || isLocked(editor, id)) {
      skippedLocked += ranges.length
      targets.delete(id)
    } else if (graph.closest(id, layer => layer.type === 'COMPONENT')) {
      componentText.add(id)
    }
  }
  // Component edits reach copies even outside the search scope. Keep their overrides in the same undo step.
  if (componentText.size) populateAllFigPages(graph)
  editor.recordEdit({ label, selection: 'restore' }, () => {
    if (componentText.size) {
      for (const node of graph.nodes.values()) {
        if (node.type !== 'TEXT' || !isLocked(editor, node.id)) continue
        if (!copySources(graph, node).isDisjointFrom(componentText)) recordInstanceOverride(graph, node.id, ['text', 'styleRuns'])
      }
    }
    for (const [id, ranges] of targets) {
      let { text, styleRuns } = graph.getNode(id)!
      // Search returns ranges in reading order. Work backwards to preserve earlier offsets.
      for (const { start, end } of ranges.reverse()) {
        const style = getStyleAt(styleRuns, start)
        const remaining = adjustRunsForDelete(styleRuns, start, end - start)
        styleRuns = insertRunsWithStyle(remaining, start, replacement.length, style)
        text = text.slice(0, start) + replacement + text.slice(end)
      }
      editor.updateNodeWithUndo(id, { text, styleRuns }, label)
      replaced += ranges.length
    }
  })
  return { replaced, skippedLocked }
}
