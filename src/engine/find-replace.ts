import type { Editor } from '@open-pencil/core'
import { adjustRunsForDelete, getStyleAt, insertRunsWithStyle } from '@open-pencil/core/text'
import type { SceneGraph } from '@open-pencil/scene-graph'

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
  const pages = options.pageId ? [options.pageId] : graph.getPages().map(page => page.id)
  for (const pageId of pages) {
    for (const { node } of graph.flattenTree(pageId)) {
      if (node.type !== 'TEXT' || graph.closest(node.id, layer => !layer.visible)) continue
      const locked = Boolean(graph.closest(node.id, layer => layer.locked))
      for (const match of node.text.matchAll(search)) {
        matches.push({ pageId, nodeId: node.id, nodeName: node.name, locked,
          start: match.index, end: match.index + match[0].length })
      }
    }
  }
  return matches
}

export async function focusTextMatch(editor: Editor, match: TextMatch) {
  if (editor.state.currentPageId !== match.pageId) await editor.switchPage(match.pageId)
  editor.select([match.nodeId])
  editor.zoomToSelection()
}

export function replaceTextMatches(editor: Editor, matches: TextMatch[], replacement: string, label: string) {
  editor.commitTextEdit()
  let replaced = 0
  let skippedLocked = 0
  editor.recordEdit({ label, selection: 'restore' }, () => {
    for (const [id, ranges] of Map.groupBy(matches, match => match.nodeId)) {
      if (ranges[0]!.locked || editor.graph.closest(id, layer => layer.locked)) {
        skippedLocked += ranges.length
        continue
      }
      let { text, styleRuns } = editor.graph.getNode(id)!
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
