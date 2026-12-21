// Public OpenPencil SDK bindings for Designer view (src/engine/ is the only folder that imports @open-pencil/*).
import { EDITOR_TOOLS, TOOL_SHORTCUTS, type Tool } from '@open-pencil/core'
import type { ConstraintType, SceneNode } from '@open-pencil/scene-graph'

export { useEditorCommands, type EditorCommandId } from '@open-pencil/vue/editor/commands'
export { useConstraints } from '@open-pencil/vue/controls/constraints'
export { useComponentProperties } from '@open-pencil/vue/controls/component-props'
export { useVariantAuthoring } from '@open-pencil/vue/controls/variants'
export { LayerTreeRoot, type LayerRow } from '@open-pencil/vue/primitives/LayerTree'
export { usePageList } from '@open-pencil/vue/primitives/PageList'
export type { ConstraintType, Tool }

export interface DesignerTool { key: Tool; label: string; shortcut: string }

const shortcuts = new Map<Tool, string>()
for (const [key, tool] of Object.entries(TOOL_SHORTCUTS)) if (tool && !shortcuts.has(tool)) shortcuts.set(tool, key)
const engineLabels = new Map<Tool, string>(EDITOR_TOOLS.map((item) => [item.key, item.label]))

/** §6 toolbar order: Move, Hand, Scale, Frame, Shape (Rectangle), Pen, Text, then other shapes and tools. */
export const DESIGNER_TOOLS: readonly DesignerTool[] = (
  [['SELECT', 'Move'], ['HAND', 'Hand'], ['SCALE', 'Scale'], ['FRAME', 'Frame'], ['RECTANGLE', 'Shape'], ['PEN', 'Pen'], ['TEXT', 'Text'],
    ['ELLIPSE', 'Ellipse'], ['LINE', 'Line'], ['POLYGON', 'Polygon'], ['STAR', 'Star'], ['SECTION', 'Section'], ['PENCIL', 'Pencil'], ['EYEDROPPER', 'Eyedropper'], ['COMMENT', 'Comment']] as const
).map(([key, label]) => ({ key, label: label ?? engineLabels.get(key) ?? key, shortcut: shortcuts.get(key) ?? '' }))

export const CONSTRAINT_OPTIONS: Readonly<Record<'horizontal' | 'vertical', ReadonlyArray<{ value: ConstraintType; label: string }>>> = {
  horizontal: [{ value: 'MIN', label: 'Left' }, { value: 'CENTER', label: 'Center' }, { value: 'MAX', label: 'Right' }, { value: 'STRETCH', label: 'Left and right' }, { value: 'SCALE', label: 'Scale' }],
  vertical: [{ value: 'MIN', label: 'Top' }, { value: 'CENTER', label: 'Center' }, { value: 'MAX', label: 'Bottom' }, { value: 'STRETCH', label: 'Top and bottom' }, { value: 'SCALE', label: 'Scale' }],
}

export const canEditNodeSize = (node: SceneNode | null) => Boolean(node && node.type !== 'CANVAS')
