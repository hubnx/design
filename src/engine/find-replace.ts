import { resizedPathTextGlyphs, type Editor } from '@open-pencil/core'
import { populateAllFigPages } from '@open-pencil/core/io/formats/fig'
import { adjustRunsForDelete, getStyleAt, insertRunsWithStyle } from '@open-pencil/core/text'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { generatedFrameOwner } from '@open-pencil/scene-graph/generated'
import { copySources, hasInstanceOverride, recordInstanceOverride } from '@open-pencil/scene-graph/instances'
import { bindingOverrideField } from '@open-pencil/scene-graph/instances/overrides'
import { isLocked } from './easy.ts'
import { openPage } from './pages.ts'

export interface TextMatch {
  pageId: string
  nodeId: string
  ownerId?: string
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
      // Selecting a generated label selects its shape, while edits still target the text child.
      const ownerId = generatedFrameOwner(graph, node)?.id
      for (const match of node.text.matchAll(search)) {
        matches.push({ pageId, nodeId: node.id, ownerId, nodeName: node.name, locked,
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

// Without outlines the editor's text update discards the imported path and its baked glyphs.
function cannotReflow(node: SceneNode) {
  const { textPathData, textPathBox: box, derivedTextGlyphs: glyphs } = node
  return !!textPathData && (!box || !glyphs?.length || !resizedPathTextGlyphs(node, glyphs, box, box))
}

// On reopen the property supplies the text again, even if the layer itself was saved.
function updateTextProperty(editor: Editor, node: SceneNode, targets: ReadonlyMap<string, TextMatch[]>) {
  const property = node.componentPropertyReferences.find(ref => ref.field === 'TEXT')
  if (!property) return
  const { propertyId } = property
  const context = editor.getComponentPropertyAuthoring(node.id)
  if (context) {
    for (const owner of context.owners) {
      const definition = owner.componentPropertyDefinitions.find(def => def.id === propertyId)
      if (!definition) continue
      if (definition.defaultValue === node.text) return
      // Changing the default writes through even to locked sources outside the search.
      const bindings = editor.getComponentPropertyBindings(owner.id, propertyId)
      const protectedSource = bindings.some(({ nodeId }) => !targets.has(nodeId) &&
        (isLocked(editor, nodeId) || cannotReflow(editor.graph.getNode(nodeId)!)))
      if (protectedSource) {
        for (const { nodeId } of bindings) {
          if (targets.has(nodeId)) editor.bindComponentProperty(nodeId, 'TEXT', null)
        }
      } else {
        editor.setComponentPropertyDefault(owner.id, propertyId, node.text)
      }
      return
    }
    return
  }
  const instance = editor.graph.closest(node.id, layer => layer.type === 'INSTANCE' &&
    editor.getInstanceComponentPropertyDefinitions(layer.id).some(def => def.id === propertyId))
  if (instance && instance.componentPropertyAssignments[propertyId] !== node.text) {
    editor.setInstanceComponentProperty(instance.id, propertyId, node.text)
  }
}

export function replaceTextMatches(editor: Editor, matches: TextMatch[], replacement: string, label: string) {
  editor.commitTextEdit()
  let skippedLocked = 0
  const skippedPaths = new Set<string>()
  let replaced = 0
  const { graph } = editor
  const targets = Map.groupBy(matches, match => match.nodeId)
  const componentText = new Set<string>()
  for (const [id, ranges] of targets) {
    if (ranges[0]!.locked || isLocked(editor, id)) {
      skippedLocked += ranges.length
      targets.delete(id)
      continue
    }
    // A case-insensitive match may already have the requested spelling and its own binding.
    const node = graph.getNode(id)!
    const changes = ranges.filter(({ start, end }) => node.text.slice(start, end) !== replacement)
    if (!changes.length) {
      targets.delete(id)
      continue
    }
    if (cannotReflow(node)) {
      skippedPaths.add(id)
      targets.delete(id)
      continue
    }
    replaced += changes.length
    targets.set(id, changes)
    if (graph.closest(id, layer => layer.type === 'COMPONENT')) componentText.add(id)
  }
  // Component edits reach copies even outside the search scope. Keep their overrides in the same undo step.
  if (componentText.size) populateAllFigPages(graph)
  editor.recordEdit({ label, selection: 'restore' }, () => {
    if (componentText.size) {
      for (const node of graph.nodes.values()) {
        if (node.type !== 'TEXT') continue
        if (!targets.has(node.id)) {
          const locked = isLocked(editor, node.id)
          if (!locked && !node.textPathData) continue
          if (copySources(graph, node).isDisjointFrom(componentText)) continue
          if (!locked && !cannotReflow(node)) continue
          recordInstanceOverride(graph, node.id, ['text', 'styleRuns'])
          // Claim just the inherited text binding so other fields still follow the component.
          if (node.boundVariables.text) graph.bindVariable(node.id, 'text', node.boundVariables.text)
          continue
        }
        // Writing to a linked copy would detach it from future edits to its component.
        if (!node.componentId || !componentText.has(node.componentId)) continue
        if (node.text !== graph.getNode(node.componentId)?.text || textFields.some(field => hasInstanceOverride(graph, node.id, field))) continue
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
    }
    // A property can drive several layers. Finish using their original offsets before it updates them.
    for (const id of targets.keys()) updateTextProperty(editor, graph.getNode(id)!, targets)
  })
  return { replaced, skippedLocked, ...(skippedPaths.size > 0 && { skippedPaths }) }
}
