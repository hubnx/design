import type { Editor } from '@open-pencil/core'
import { populateAllFigPages } from '@open-pencil/core/io/formats/fig'
import { adjustRunsForDelete, getStyleAt, insertRunsWithStyle } from '@open-pencil/core/text'
import type { SceneGraph } from '@open-pencil/scene-graph'
import { copySources, hasInstanceOverride, recordInstanceOverride } from '@open-pencil/scene-graph/instances'
import { bindingOverrideField } from '@open-pencil/scene-graph/instances/overrides'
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
  const word = String.raw`[\p{L}\p{M}\p{N}_]`
  const pattern = options.wholeWord ? `(?<!${word})${literal}(?!${word})` : literal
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

const textFields = ['text', 'styleRuns', bindingOverrideField('text')]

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
        if (node.type !== 'TEXT') continue
        if (isLocked(editor, node.id)) {
          if (!copySources(graph, node).isDisjointFrom(componentText)) recordInstanceOverride(graph, node.id, ['text', 'styleRuns'])
          continue
        }
        // Writing to a linked copy would detach it from future edits to its component.
        const ranges = targets.get(node.id)
        if (!ranges || !node.componentId || !componentText.has(node.componentId)) continue
        if (node.text !== graph.getNode(node.componentId)?.text || textFields.some(field => hasInstanceOverride(graph, node.id, field))) continue
        replaced += ranges.length
        targets.delete(node.id)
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
      editor.unbindVariable(id, 'text')
      editor.updateNodeWithUndo(id, { text, styleRuns }, label)
      replaced += ranges.length
    }
  })
  return { replaced, skippedLocked }
}
