import { resizedPathTextGlyphs, type Editor } from '@open-pencil/core'
import { populateAllFigPages } from '@open-pencil/core/io/formats/fig'
import { adjustRunsForDelete, getStyleAt, insertRunsWithStyle } from '@open-pencil/core/text'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { findComponentPropertyTargets } from '@open-pencil/scene-graph/components'
import { generatedFrameKind, generatedFrameOwner, generatedFrameText } from '@open-pencil/scene-graph/generated'
import { copySources, hasInstanceOverride, recordInstanceOverride } from '@open-pencil/scene-graph/instances'
import { bindingOverrideField } from '@open-pencil/scene-graph/instances/overrides'
import { defaultNodeName } from '@open-pencil/scene-graph/node-defaults'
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

// A shared default can change more sources than the search targeted. Identify all their
// copies before editing, but wait to write the property until every range has been replaced.
function prepareTextProperties(editor: Editor, targets: ReadonlyMap<string, TextMatch[]>, componentText: Set<string>) {
  const { graph } = editor
  const handled = new Set<string>()
  const updates: (() => void)[] = []
  const protectedLabel = (id: string) => !targets.has(id) && (isLocked(editor, id) || cannotReflow(graph.getNode(id)!))
  for (const id of targets.keys()) {
    if (handled.has(id)) continue
    const node = graph.getNode(id)!
    const property = node.componentPropertyReferences.find(ref => ref.field === 'TEXT')
    if (!property) continue
    const { propertyId } = property
    const context = editor.getComponentPropertyAuthoring(id)
    if (context) {
      const owner = context.owners.find(layer => layer.componentPropertyDefinitions.some(def => def.id === propertyId))
      if (!owner) continue
      const sources = editor.getComponentPropertyBindings(owner.id, propertyId).map(binding => binding.nodeId)
      for (const source of sources) handled.add(source)
      if (sources.some(protectedLabel)) {
        for (const source of sources) {
          if (targets.has(source)) editor.bindComponentProperty(source, 'TEXT', null)
        }
      } else {
        for (const source of sources) componentText.add(source)
        updates.push(() => editor.setComponentPropertyDefault(owner.id, propertyId, node.text))
      }
      continue
    }
    const instance = graph.closest(id, layer => layer.type === 'INSTANCE' &&
      editor.getInstanceComponentPropertyDefinitions(layer.id).some(def => def.id === propertyId))
    if (!instance) continue
    const copies = findComponentPropertyTargets(graph, instance, propertyId).map(copy => copy.node.id)
    for (const copy of copies) handled.add(copy)
    if (!copies.some(protectedLabel)) {
      updates.push(() => {
        if (instance.componentPropertyAssignments[propertyId] !== node.text) {
          editor.setInstanceComponentProperty(instance.id, propertyId, node.text)
        }
      })
    } else if (propertyId in instance.componentPropertyAssignments) {
      // An assignment wins over individual text overrides on reopen. Keep its current
      // values as per-label overrides instead, so the locked sibling keeps its text.
      for (const copy of copies) recordInstanceOverride(graph, copy, ['text'])
      const assignments = { ...instance.componentPropertyAssignments }
      delete assignments[propertyId]
      graph.updateNode(instance.id, { componentPropertyAssignments: assignments })
    }
  }
  return updates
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
    // Writing to a linked copy would detach it from future edits to its component.
    for (const id of targets.keys()) {
      const node = graph.getNode(id)!
      if (!node.componentId || !componentText.has(node.componentId)) continue
      if (node.text !== graph.getNode(node.componentId)?.text || textFields.some(field => hasInstanceOverride(graph, id, field))) continue
      targets.delete(id)
    }
    const updates = prepareTextProperties(editor, targets, componentText)
    if (componentText.size) {
      for (const node of graph.nodes.values()) {
        if (node.type !== 'TEXT' || targets.has(node.id)) continue
        const locked = isLocked(editor, node.id)
        if (!locked && !node.textPathData) continue
        if (copySources(graph, node).isDisjointFrom(componentText)) continue
        if (!locked && !cannotReflow(node)) continue
        recordInstanceOverride(graph, node.id, ['text', 'styleRuns'])
        // Claim just the inherited text binding so other fields still follow the component.
        if (node.boundVariables.text) graph.bindVariable(node.id, 'text', node.boundVariables.text)
      }
    }
    for (const [id, ranges] of targets) {
      const node = graph.getNode(id)!
      let { text, styleRuns } = node
      // Search returns ranges in reading order. Work backwards to preserve earlier offsets.
      for (const { start, end } of ranges.reverse()) {
        const style = getStyleAt(styleRuns, start)
        const remaining = adjustRunsForDelete(styleRuns, start, end - start)
        styleRuns = insertRunsWithStyle(remaining, start, replacement.length, style)
        text = text.slice(0, start) + replacement + text.slice(end)
      }
      editor.unbindVariable(id, 'text')
      editor.updateNodeWithUndo(id, { text, styleRuns }, label)
      const frame = generatedFrameOwner(graph, node)
      if (frame?.autoRename && generatedFrameKind(frame)?.namedByText && generatedFrameText(graph, frame)?.id === id) {
        editor.updateNodeWithUndo(frame.id, { name: text.trim() ? text : defaultNodeName(frame.type) }, label)
      }
    }
    for (const update of updates) update()
  })
  return { replaced, skippedLocked, ...(skippedPaths.size > 0 && { skippedPaths }) }
}
