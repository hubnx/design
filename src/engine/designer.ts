// Public OpenPencil SDK bindings for Designer view (src/engine/ is the only folder that imports @open-pencil/*).
import { EDITOR_TOOLS, TOOL_SHORTCUTS, type Editor, type Tool } from '@open-pencil/core'
import type { BlendMode, ConstraintType, SceneNode } from '@open-pencil/scene-graph'
import { deriveVariantProperties } from '@open-pencil/scene-graph/variant-properties'

export { LayerThumbnails } from '@open-pencil/core'
export { useEditorCommands, type EditorCommandId } from '@open-pencil/vue/editor/commands'
export { useAppearance } from '@open-pencil/vue/controls/appearance'
export { useConstraints } from '@open-pencil/vue/controls/constraints'
export { useLayout } from '@open-pencil/vue/controls/layout'
export { useComponentProperties } from '@open-pencil/vue/controls/component-props'
export { useVariantAuthoring } from '@open-pencil/vue/controls/variants'
export { LayerTreeRoot, type LayerRow } from '@open-pencil/vue/primitives/LayerTree'
export { usePageList } from '@open-pencil/vue/primitives/PageList'
export type { BlendMode, ConstraintType, Tool }
/** Every blend mode a layer can take. A new layer has Pass through. */
export const BLEND_MODES: readonly BlendMode[] = ['PASS_THROUGH', 'NORMAL', 'DARKEN', 'MULTIPLY', 'LINEAR_BURN', 'COLOR_BURN', 'LIGHTEN', 'SCREEN', 'LINEAR_DODGE',
  'COLOR_DODGE', 'OVERLAY', 'SOFT_LIGHT', 'HARD_LIGHT', 'DIFFERENCE', 'EXCLUSION', 'HUE', 'SATURATION', 'COLOR', 'LUMINOSITY']

export interface DesignerTool { key: Tool; label: string; shortcut: string }

const shortcuts = new Map<Tool, string>()
for (const [key, tool] of Object.entries(TOOL_SHORTCUTS)) if (tool && !shortcuts.has(tool)) shortcuts.set(tool, key)
const engineLabels = new Map<Tool, string>(EDITOR_TOOLS.map((item) => [item.key, item.label]))

/** §6 toolbar order: Move, Hand, Scale, Frame, Shape (Rectangle), Pen, Text, then other shapes and tools. */
export const DESIGNER_TOOLS: readonly DesignerTool[] = (
  [['SELECT', 'Move'], ['HAND', 'Hand'], ['SCALE', 'Scale'], ['FRAME', 'Frame'], ['RECTANGLE', 'Shape'], ['PEN', 'Pen'], ['TEXT', 'Text'],
    ['ELLIPSE', 'Ellipse'], ['LINE', 'Line'], ['POLYGON', 'Polygon'], ['STAR', 'Star'], ['SECTION', 'Section'], ['PENCIL', 'Pencil'], ['EYEDROPPER', 'Eyedropper'],
    ['SPEC', 'Spec'], ['STICKY', 'Sticky note'], ['SHAPE_WITH_TEXT', 'Shape with text'], ['CONNECTOR', 'Connector']] as const
).map(([key, label]) => ({ key, label: label ?? engineLabels.get(key) ?? key, shortcut: shortcuts.get(key) ?? '' }))

/** The keys that pick a tool in a design. */
export const toolKeys = Object.keys(TOOL_SHORTCUTS)

export const CONSTRAINT_OPTIONS: Readonly<Record<'horizontal' | 'vertical', ReadonlyArray<{ value: ConstraintType; label: string }>>> = {
  horizontal: [{ value: 'MIN', label: 'Left' }, { value: 'CENTER', label: 'Center' }, { value: 'MAX', label: 'Right' }, { value: 'STRETCH', label: 'Left and right' }, { value: 'SCALE', label: 'Scale' }],
  vertical: [{ value: 'MIN', label: 'Top' }, { value: 'CENTER', label: 'Center' }, { value: 'MAX', label: 'Bottom' }, { value: 'STRETCH', label: 'Top and bottom' }, { value: 'SCALE', label: 'Scale' }],
}

export const canEditNodeSize = (node: SceneNode | null) => Boolean(node && node.type !== 'CANVAS')

/** A value set by hand leaves the variable it followed, which would put it back when the file is opened. Called inside that change's Undo step. */
export function leaveVariables(editor: Editor, ids: Iterable<string>, followed: (path: string) => boolean) {
  for (const id of ids) {
    for (const path of Object.keys(editor.graph.getNode(id)?.boundVariables ?? {})) if (followed(path)) editor.unbindVariable(id, path)
  }
}

/** Whether the selected layers sit side by side where the engine takes new ones, so not inside an instance: it declines the rest without a word. */
export function canRegroup(editor: Editor) {
  const [parent, ...others] = new Set(editor.getSelectedNodes().map((node) => node.parentId))
  return Boolean(parent) && !others.length && editor.acceptsChildren(parent!)
}

/** One Undo step, names included. False when the selected layers aren't components side by side. */
export function combineAsVariants(editor: Editor) {
  const nodes = editor.getSelectedNodes()
  if (nodes.length < 2 || nodes.some((node) => node.type !== 'COMPONENT') || !canRegroup(editor)) return false
  editor.recordEdit({ label: 'Combine as variants', selection: 'restore' }, () => {
    nameVariants(editor, nodes)
    editor.createComponentSetFromComponents()
  })
}

/** The engine reads variant properties from names alone, and makes none without `/` or `Property=Value`. */
function nameVariants(editor: Editor, nodes: readonly SceneNode[]) {
  const named = deriveVariantProperties(nodes, () => '')
  // Two variants of one name, as from Button/Default and Badge/Default, would be a single choice.
  if (named && new Set([...named.variants.values()].map(({ name }) => name)).size === nodes.length) return
  const plain = (name: string) => name.replace(/[/=,]/g, ' ').trim()
  const set = plain(nodes[0]?.name ?? '')
  const taken = new Set<string>()
  for (const node of nodes) {
    const own = plain(node.name)
    let value = own
    for (let n = 2; taken.has(value); n++) value = `${own} ${n}`
    taken.add(value)
    editor.updateNodeWithUndo(node.id, { name: `${set}/${value}` }, 'Name variant')
  }
}
