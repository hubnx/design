// Shapes, frames and bundled Lucide icons dropped onto the canvas, each as one undoable step.
import type { Editor } from '@open-pencil/core'
import { iconColor, placeIcon } from '@open-pencil/core/icons'
import type { Fill, NodeType, SceneNode, Stroke, StrokeCap } from '@open-pencil/scene-graph'
import { WHITE } from '@open-pencil/scene-graph/constants'
import { readIcon } from '@open-pencil/scene-graph/icons'
import type { Color } from '@open-pencil/scene-graph/primitives'

export type ShapeKind = 'rectangle' | 'rounded-rectangle' | 'ellipse' | 'triangle' | 'star' | 'line' | 'arrow'
export type FrameKind = 'phone' | 'browser' | 'photo-print'
export type ElementRequest = { kind: 'shape'; id: ShapeKind } | { kind: 'frame'; id: FrameKind } | { kind: 'icon'; id: string }
export interface CanvasPoint { x: number; y: number }

/** Design's light accent (#b4470a, ui.md §3), used when no selection supplies a colour. */
export const ELEMENT_ACCENT: Color = { r: 0xb4 / 255, g: 0x47 / 255, b: 0x0a / 255, a: 1 }
export const ELEMENT_ICON_SIZE = 64

export const SHAPES: readonly { id: ShapeKind; label: string; width: number; height: number }[] = [
  { id: 'rectangle', label: 'Rectangle', width: 160, height: 120 },
  { id: 'rounded-rectangle', label: 'Rounded rectangle', width: 160, height: 120 },
  { id: 'ellipse', label: 'Ellipse', width: 140, height: 140 },
  { id: 'triangle', label: 'Triangle', width: 160, height: 140 },
  { id: 'star', label: 'Star', width: 160, height: 160 },
  { id: 'line', label: 'Line', width: 160, height: 0 },
  { id: 'arrow', label: 'Arrow', width: 160, height: 24 },
]

export const FRAMES: readonly { id: FrameKind; label: string; width: number; height: number }[] = [
  { id: 'phone', label: 'Phone', width: 260, height: 520 },
  { id: 'browser', label: 'Browser window', width: 480, height: 320 },
  { id: 'photo-print', label: 'Photo print', width: 300, height: 360 },
]

export const FEATURED_ICONS: readonly string[] = [
  'lucide:heart', 'lucide:star', 'lucide:arrow-right', 'lucide:check', 'lucide:mail', 'lucide:phone', 'lucide:map-pin', 'lucide:calendar',
  'lucide:clock', 'lucide:camera', 'lucide:sun', 'lucide:flame', 'lucide:award', 'lucide:bookmark', 'lucide:globe', 'lucide:house',
]

const solid = (color: Color, opacity = 1): Fill => ({ type: 'SOLID', color: { ...color }, opacity, visible: true })
const stroke = (color: Color, weight = 4, cap: StrokeCap = 'NONE'): Stroke =>
  ({ type: 'SOLID', color: { ...color }, opacity: 1, visible: true, weight, align: 'CENTER', cap })
const solidColor = (paints: readonly { type: string; visible: boolean; color: Color }[]): Color | null => {
  const paint = paints.find((item) => item.visible && item.type === 'SOLID')
  return paint ? { ...paint.color, a: 1 } : null
}

export function iconLabel(name: string): string {
  const raw = (name.includes(':') ? name.slice(name.indexOf(':') + 1) : name).replaceAll('-', ' ')
  return raw ? raw[0]!.toUpperCase() + raw.slice(1) : name
}

export function elementColor(editor: Editor, containerId?: string): Color {
  const selected = editor.getSelectedNode()
  if (selected) {
    const tinted = readIcon(selected) ? iconColor(editor.graph, selected) : null
    if (tinted) return { ...tinted, a: 1 }
    // Skip the target container's own background fill so new elements stay visible on it.
    const found = (selected.id === containerId ? null : solidColor(selected.fills)) ?? solidColor(selected.strokes)
    if (found) return found
  }
  return { ...ELEMENT_ACCENT }
}

function placement(editor: Editor, width: number, height: number, at?: CanvasPoint) {
  const viewport = editor.getViewportSize()
  const point = at ?? editor.screenToCanvas(viewport.width / 2, viewport.height / 2)
  const pageId = editor.state.currentPageId
  let parentId = pageId
  const entered = editor.state.enteredContainerId
  if (entered && editor.graph.getNode(entered) && !editor.graph.closest(entered, (node) => node.locked)) {
    parentId = entered
  } else {
    const children = editor.graph.getChildren(pageId)
    for (let i = children.length - 1; i >= 0; i--) {
      const child = children[i]!
      if (child.type !== 'FRAME' || !child.visible || child.locked || readIcon(child) || child.width < width || child.height < height) continue
      const pos = editor.graph.getAbsolutePosition(child.id)
      if (point.x >= pos.x && point.x <= pos.x + child.width && point.y >= pos.y && point.y <= pos.y + child.height) { parentId = child.id; break }
    }
  }
  const origin = parentId === pageId ? { x: 0, y: 0 } : editor.graph.getAbsolutePosition(parentId)
  const parent = editor.graph.getNode(parentId)
  return {
    parentId, x: Math.round(point.x - origin.x - width / 2), y: Math.round(point.y - origin.y - height / 2),
    layoutPositioning: (parent && parent.layoutMode !== 'NONE' ? 'ABSOLUTE' : undefined) as 'ABSOLUTE' | undefined,
  }
}

function commitNode(editor: Editor, label: string, ownStep: boolean, create: () => SceneNode): string {
  const id = editor.recordEdit({ label: `Add ${label}`, selection: 'restore', ownStep }, () => {
    const node = create()
    editor.select([node.id])
    return node.id
  })
  editor.requestRender()
  return id
}

function createShapeNode(editor: Editor, kind: ShapeKind, color: Color, base: Partial<SceneNode>, parentId: string): SceneNode {
  const zero = { x: 0, y: 0 }
  const spec: Record<ShapeKind, [NodeType, Partial<SceneNode>]> = {
    rectangle: ['RECTANGLE', { fills: [solid(color)] }],
    'rounded-rectangle': ['RECTANGLE', { cornerRadius: 24, fills: [solid(color)] }],
    ellipse: ['ELLIPSE', { fills: [solid(color)] }],
    triangle: ['POLYGON', { pointCount: 3, fills: [solid(color)] }],
    star: ['STAR', { pointCount: 5, starInnerRadius: 0.382, fills: [solid(color)] }],
    line: ['LINE', { fills: [], strokes: [stroke(color, 4, 'ROUND')] }],
    arrow: ['VECTOR', {
      fills: [], strokes: [stroke(color, 4, 'ROUND')],
      vectorNetwork: { vertices: [{ x: 0, y: 12, strokeCap: 'NONE' }, { x: 160, y: 12, strokeCap: 'ARROW_LINES' }], segments: [{ start: 0, end: 1, tangentStart: zero, tangentEnd: zero }], regions: [] },
    }],
  }
  const [type, overrides] = spec[kind]
  return editor.graph.createNode(type, parentId, { ...base, ...overrides })
}

function createFrameNode(editor: Editor, kind: FrameKind, color: Color, base: Partial<SceneNode>, parentId: string): SceneNode {
  const specs: Record<FrameKind, { frame: Partial<SceneNode>; parts: Array<[NodeType, Partial<SceneNode>]> }> = {
    phone: {
      frame: { cornerRadius: 36, clipsContent: true, fills: [solid(color)] },
      parts: [
        ['RECTANGLE', { name: 'Screen', x: 12, y: 12, width: 236, height: 496, cornerRadius: 26, fills: [solid(WHITE)] }],
        ['RECTANGLE', { name: 'Top bar', x: 92, y: 24, width: 76, height: 18, cornerRadius: 9, fills: [solid(color)] }],
        ['RECTANGLE', { name: 'Home indicator', x: 88, y: 492, width: 84, height: 4, cornerRadius: 2, fills: [solid(color, 0.35)] }],
      ],
    },
    browser: {
      frame: { cornerRadius: 12, clipsContent: true, fills: [solid(WHITE)], strokes: [stroke(color, 2)] },
      parts: [
        ['RECTANGLE', { name: 'Title bar', x: 0, y: 0, width: 480, height: 36, fills: [solid(color)] }],
        ...[14, 30, 46].map((x): [NodeType, Partial<SceneNode>] => ['ELLIPSE', { name: 'Window control', x, y: 13, width: 10, height: 10, fills: [solid(WHITE, 0.85)] }]),
        ['RECTANGLE', { name: 'Address bar', x: 72, y: 8, width: 320, height: 20, cornerRadius: 10, fills: [solid(WHITE, 0.25)] }],
        ['RECTANGLE', { name: 'Content', x: 0, y: 36, width: 480, height: 284, fills: [solid(WHITE)] }],
      ],
    },
    'photo-print': {
      frame: { cornerRadius: 4, clipsContent: true, fills: [solid(WHITE)], strokes: [stroke(color, 2)] },
      parts: [['RECTANGLE', { name: 'Photo', x: 18, y: 18, width: 264, height: 264, cornerRadius: 2, fills: [solid(color, 0.16)], strokes: [stroke(color, 1)] }]],
    },
  }
  const spec = specs[kind]
  const frame = editor.graph.createNode('FRAME', parentId, { ...base, ...spec.frame })
  for (const [type, overrides] of spec.parts) editor.graph.createNode(type, frame.id, overrides)
  return frame
}

function insertGeometry(editor: Editor, meta: { label: string; width: number; height: number }, at: CanvasPoint | undefined,
  make: (color: Color, base: Partial<SceneNode>, parentId: string) => SceneNode): string {
  editor.commitTextEdit(); editor.setTool('SELECT')
  const target = placement(editor, meta.width, meta.height, at)
  const base: Partial<SceneNode> = {
    name: meta.label, x: target.x, y: target.y, width: meta.width, height: meta.height,
    ...(target.layoutPositioning ? { layoutPositioning: target.layoutPositioning } : {}),
  }
  return commitNode(editor, meta.label, false, () => make(elementColor(editor, target.parentId), base, target.parentId))
}

export const insertShape = (editor: Editor, kind: ShapeKind, at?: CanvasPoint): string =>
  insertGeometry(editor, SHAPES.find((shape) => shape.id === kind)!, at, (color, base, parentId) => createShapeNode(editor, kind, color, base, parentId))

export const insertFrame = (editor: Editor, kind: FrameKind, at?: CanvasPoint): string =>
  insertGeometry(editor, FRAMES.find((frame) => frame.id === kind)!, at, (color, base, parentId) => createFrameNode(editor, kind, color, base, parentId))

export async function insertIcon(editor: Editor, name: string, at?: CanvasPoint): Promise<string | null> {
  editor.commitTextEdit(); editor.setTool('SELECT')
  const graph = editor.graph
  const target = placement(editor, ELEMENT_ICON_SIZE, ELEMENT_ICON_SIZE, at)
  const color = elementColor(editor, target.parentId)
  const icon = (await editor.iconProvider.icons([name], ELEMENT_ICON_SIZE)).get(name)
  if (!icon || !icon.paths.length) throw new Error(`Icon “${name}” not found`)
  if (editor.graph !== graph) return null
  return commitNode(editor, iconLabel(name), true, () => {
    const parentId = editor.graph.getNode(target.parentId) ? target.parentId : editor.state.currentPageId
    return placeIcon(editor.graph, parentId, icon, {
      size: ELEMENT_ICON_SIZE, color,
      overrides: { x: target.x, y: target.y, ...(target.layoutPositioning && parentId === target.parentId ? { layoutPositioning: target.layoutPositioning } : {}) },
    })
  })
}

export const insertElement = (editor: Editor, request: ElementRequest, at?: CanvasPoint): Promise<string | null> | string =>
  request.kind === 'shape' ? insertShape(editor, request.id, at)
    : request.kind === 'frame' ? insertFrame(editor, request.id, at) : insertIcon(editor, request.id, at)

export async function searchIcons(editor: Editor, query: string, limit = 64): Promise<{ icons: string[]; total: number }> {
  const term = query.trim()
  if (!term) return { icons: [...FEATURED_ICONS], total: FEATURED_ICONS.length }
  const result = await editor.iconProvider.search(term, { prefix: 'lucide', limit })
  return { icons: result.icons, total: result.total }
}
