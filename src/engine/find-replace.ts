import { resizedPathTextGlyphs, type Editor } from '@open-pencil/core'
import { populateAllFigPages } from '@open-pencil/core/io/formats/fig'
import { adjustRunsForDelete, getStyleAt, insertRunsWithStyle } from '@open-pencil/core/text'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { findComponentPropertyTargets } from '@open-pencil/scene-graph/components'
import { generatedFrameKind, generatedFrameOwner, generatedFrameText } from '@open-pencil/scene-graph/generated'
import { copySources, findInstanceAncestor, hasInstanceOverride, recordInstanceOverride } from '@open-pencil/scene-graph/instances'
import { getInstanceOverride } from '@open-pencil/scene-graph/instances/overrides'
import { defaultNodeName } from '@open-pencil/scene-graph/node-defaults'
import { collectionsResolving } from '@open-pencil/scene-graph/variables'
import { isLocked, restoreInheritedFields, textBinding } from './easy.ts'
import { openPage } from './pages.ts'

export interface TextMatch {
  pageId: string
  nodeId: string
  ownerId?: string
  nodeName: string
  text: string
  start: number
  end: number
  locked: boolean
}

type FindOptions = { pageId?: string; matchCase?: boolean; wholeWord?: boolean }

export function findTextMatches(graph: SceneGraph, query: string, options: FindOptions = {}): TextMatch[] {
  if (!query) return []
  // RegExp.escape came to iPhones with 18.2.
  const literal = query.replace(/[\\^$.*+?()[\]{}|]/g, String.raw`\$&`)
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
        matches.push({ pageId, nodeId: node.id, ownerId, nodeName: node.name, text: node.text, locked,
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

// A .fig stores the characters with the style runs. Treat a saved styled label
// matching its source as inherited. A live text edit records a flag instead.
function hasTextOverride(graph: SceneGraph, id: string) {
  if (hasInstanceOverride(graph, id, textBinding)) return true
  if (!hasInstanceOverride(graph, id, 'text')) return false
  const label = graph.getNode(id)!
  const instance = findInstanceAncestor(graph, id)!
  return !label.styleRuns.length || !label.componentId ||
    graph.getNode(label.componentId)?.text !== label.text ||
    getInstanceOverride(instance.instanceOverrides, instance.id, id, 'text') !== label.text
}

function inheritsText(graph: SceneGraph, node: SceneNode, ranges: readonly TextMatch[]) {
  if (node.text !== ranges[0]!.text || hasTextOverride(graph, node.id)) return false
  const property = node.componentPropertyReferences.find(ref => ref.field === 'TEXT')
  return !property || !graph.closest(node.id, layer => layer.type === 'INSTANCE' &&
    property.propertyId in layer.componentPropertyAssignments)
}

function automaticallyNamedFrame(graph: SceneGraph, node: SceneNode) {
  const frame = generatedFrameOwner(graph, node)
  if (!frame?.autoRename || !generatedFrameKind(frame)?.namedByText) return
  if (generatedFrameText(graph, frame)?.id === node.id) return frame
}

function replacementChanges(node: SceneNode, ranges: readonly TextMatch[], replacement: string) {
  let { text, styleRuns } = node
  // Work backwards without reversing the ranges shared with linked copies.
  for (let i = ranges.length - 1; i >= 0; i--) {
    const { start, end } = ranges[i]!
    const style = getStyleAt(styleRuns, start)
    const remaining = adjustRunsForDelete(styleRuns, start, end - start)
    styleRuns = insertRunsWithStyle(remaining, start, replacement.length, style)
    text = text.slice(0, start) + replacement + text.slice(end)
  }
  return { text, styleRuns }
}

// Without outlines the editor's text update discards the imported path and its baked glyphs.
function cannotReflow(node: SceneNode) {
  const { textPathData, textPathBox: box, derivedTextGlyphs: glyphs } = node
  return !!textPathData && (!box || !glyphs?.length || !resizedPathTextGlyphs(node, glyphs, box, box))
}

// A shared default can change more sources than the search targeted. Identify all their
// copies before editing, but wait to write the property until every range has been replaced.
function prepareTextProperties(editor: Editor, targets: Map<string, TextMatch[]>, componentRanges: Map<string, TextMatch[]>) {
  const { graph } = editor
  const handled = new Set<string>()
  const updates: (() => void)[] = []

  // Property setters change only the text. Move sibling styles and rename shapes
  // with the same ranges, without counting them as additional search hits.
  function includeAffectedSiblings(ids: string[], ranges: TextMatch[]) {
    for (const id of ids) {
      if (targets.has(id)) continue
      const sibling = graph.getNode(id)!
      if (sibling.styleRuns.length || automaticallyNamedFrame(graph, sibling)) targets.set(id, ranges)
    }
  }

  for (const [id, ranges] of targets) {
    if (handled.has(id)) continue
    const node = graph.getNode(id)!
    const property = node.componentPropertyReferences.find(ref => ref.field === 'TEXT')
    if (!property) continue
    const { propertyId } = property
    const needsSeparateEdit = (otherId: string) => {
      const other = graph.getNode(otherId)!
      if (other.text !== node.text) return true
      return !targets.has(otherId) && (isLocked(editor, otherId) || cannotReflow(other))
    }
    const context = editor.getComponentPropertyAuthoring(id)
    if (context) {
      const owner = context.owners.find(layer => layer.componentPropertyDefinitions.some(def => def.id === propertyId))
      if (!owner) continue
      const sources = editor.getComponentPropertyBindings(owner.id, propertyId).map(binding => binding.nodeId)
      for (const source of sources) handled.add(source)
      if (sources.some(needsSeparateEdit)) {
        for (const source of sources) {
          if (targets.has(source)) editor.bindComponentProperty(source, 'TEXT', null)
        }
      } else {
        for (const source of sources) componentRanges.set(source, ranges)
        includeAffectedSiblings(sources, ranges)
        updates.push(() => editor.setComponentPropertyDefault(owner.id, propertyId, node.text))
      }
      continue
    }
    const instance = graph.closest(id, layer => layer.type === 'INSTANCE' &&
      editor.getInstanceComponentPropertyDefinitions(layer.id).some(def => def.id === propertyId))
    if (!instance) continue
    const copies = findComponentPropertyTargets(graph, instance, propertyId).map(copy => copy.node.id)
    for (const copy of copies) handled.add(copy)
    // Easy edits are per-label overrides unless an assignment already drives the group.
    // An assignment itself records a text override on every label.
    const assigned = propertyId in instance.componentPropertyAssignments
    if (!assigned && copies.some(copy => hasTextOverride(graph, copy))) continue
    if (!copies.some(needsSeparateEdit)) {
      includeAffectedSiblings(copies, ranges)
      updates.push(() => {
        if (instance.componentPropertyAssignments[propertyId] !== node.text) {
          editor.setInstanceComponentProperty(instance.id, propertyId, node.text)
        }
      })
    } else if (assigned) {
      // An assignment wins over individual text overrides on reopen. Keep its current
      // values as per-label overrides instead, so untouched siblings keep their text.
      for (const copy of copies) recordInstanceOverride(graph, copy, ['text'])
      const assignments = { ...instance.componentPropertyAssignments }
      delete assignments[propertyId]
      graph.updateNode(instance.id, { componentPropertyAssignments: assignments })
    }
  }
  return updates
}

function updateComponentCopies(editor: Editor, targets: ReadonlyMap<string, TextMatch[]>,
  componentRanges: ReadonlyMap<string, TextMatch[]>, replacement: string, linkedMatches: ReadonlySet<string>) {
  const { graph } = editor
  const collections = new Map<string, Set<string>>()
  function differentMode(variable: string, source: string, copy: string) {
    if (!collections.has(variable)) collections.set(variable, collectionsResolving(graph, [variable]))
    return collections.get(variable)!.values().some(id =>
      graph.getNodeVariableModeId(source, id) !== graph.getNodeVariableModeId(copy, id))
  }
  for (const node of graph.nodes.values()) {
    if (node.type !== 'TEXT' || targets.has(node.id)) continue
    const locked = isLocked(editor, node.id)
    const styled = node.styleRuns.length > 0 && hasInstanceOverride(graph, node.id, 'styleRuns')
    if (!locked && !node.textPathData && !styled && !node.boundVariables.text) continue
    const source = copySources(graph, node).values().find(id => componentRanges.has(id))
    if (!source) continue
    const ranges = componentRanges.get(source)!
    // Two languages can share today's spelling. Keep the other mode bound
    // unless the search explicitly included that copy too.
    const variable = node.boundVariables.text
    const translated = variable && !linkedMatches.has(node.id) &&
      (node.text !== ranges[0]!.text || differentMode(variable, source, node.id))
    const protectedCopy = locked || cannotReflow(node)
    if (protectedCopy || translated) {
      // A text override would also freeze future changes to the translated variable.
      if (protectedCopy) recordInstanceOverride(graph, node.id, ['text', 'styleRuns'])
      const frame = automaticallyNamedFrame(graph, node)
      if (frame) recordInstanceOverride(graph, frame.id, ['name'])
      // Claim just the inherited text binding so other fields still follow the component.
      if (node.boundVariables.text) graph.bindVariable(node.id, 'text', node.boundVariables.text)
      continue
    }
    // The copy owns its character styles. Move them with the text without recording a text override.
    if (styled && inheritsText(graph, node, ranges)) {
      if (hasInstanceOverride(graph, node.id, 'text')) {
        restoreInheritedFields(graph, findInstanceAncestor(graph, node.id)!, node.id, ['text'])
      }
      editor.updateTextEditNode(node.id, replacementChanges(node, ranges, replacement))
    }
  }
}

export function replaceTextMatches(editor: Editor, matches: TextMatch[], replacement: string, label: string) {
  editor.commitTextEdit()
  editor.flushComponentSync()
  let skippedLocked = 0
  const skippedPaths = new Set<string>()
  let replaced = 0
  const { graph } = editor
  const targets = Map.groupBy(matches, match => match.nodeId)
  const componentRanges = new Map<string, TextMatch[]>()
  for (const [id, ranges] of targets) {
    // Committing a shared property can change other labels after Find measured them.
    const node = graph.getNode(id)
    if (!node || node.text !== ranges[0]!.text) {
      targets.delete(id)
      continue
    }
    if (ranges[0]!.locked || isLocked(editor, id)) {
      skippedLocked += ranges.length
      targets.delete(id)
      continue
    }
    // A case-insensitive match may already have the requested spelling and its own binding.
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
    if (graph.closest(id, layer => layer.type === 'COMPONENT')) componentRanges.set(id, changes)
  }
  // Component edits reach copies even outside the search scope. Keep their overrides in the same undo step.
  if (componentRanges.size) populateAllFigPages(graph)
  editor.recordEdit({ label, selection: 'restore' }, () => {
    // Direct edits claim the text as an override. Let linked copies inherit it instead.
    const linkedMatches = new Set<string>()
    for (const id of targets.keys()) {
      const node = graph.getNode(id)!
      const ranges = node.componentId && componentRanges.get(node.componentId)
      if (ranges && inheritsText(graph, node, ranges)) {
        if (node.boundVariables.text) linkedMatches.add(id)
        targets.delete(id)
      }
    }
    const updates = prepareTextProperties(editor, targets, componentRanges)
    if (componentRanges.size) updateComponentCopies(editor, targets, componentRanges, replacement, linkedMatches)
    for (const [id, ranges] of targets) {
      const node = graph.getNode(id)!
      const { text, styleRuns } = replacementChanges(node, ranges, replacement)
      editor.unbindVariable(id, 'text')
      editor.updateNodeWithUndo(id, { text, styleRuns }, label)
      const frame = automaticallyNamedFrame(graph, node)
      if (frame) {
        editor.updateNodeWithUndo(frame.id, { name: text.trim() ? text : defaultNodeName(frame.type) }, label)
      }
    }
    for (const update of updates) update()
  })
  return { replaced, skippedLocked, ...(skippedPaths.size > 0 && { skippedPaths }) }
}
