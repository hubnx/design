// Shapes, frames and bundled Lucide icons dropped onto the canvas, each as one undoable step.
import type { Editor } from '@open-pencil/core'
import { iconColor, placeIcon, type IconData } from '@open-pencil/core/icons'
import type { Fill, NodeType, SceneGraph, SceneNode, Stroke, StrokeCap } from '@open-pencil/scene-graph'
import { compositeOver, contrastRatio, readableForeground } from '@open-pencil/scene-graph/color'
import { BLACK, WHITE } from '@open-pencil/scene-graph/constants'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import { isPointInNode } from '@open-pencil/scene-graph/hit-test'
import { readIcon } from '@open-pencil/scene-graph/icons'
import { paintOrder } from '@open-pencil/scene-graph/layout'
import Matrix from '@open-pencil/scene-graph/matrix'
import { clipsChildren } from '@open-pencil/scene-graph/node-defaults'
import { hitsShape } from '@open-pencil/scene-graph/outline'
import { paintShows } from '@open-pencil/scene-graph/paints'
import type { Color } from '@open-pencil/scene-graph/primitives'
import { claimSlotContent, slotScope } from '@open-pencil/scene-graph/slots'
import { endEdits } from './document-io.ts'
import { putOnTop } from './easy.ts'
import { bundledIcons, hasLoadedLucideIcon, hasLucideIcon, loadLucide } from './icons.ts'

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
const solidColor = (paints: readonly { type: string; visible: boolean; color: Color; opacity?: number }[], minAlpha = 0): Color | null => {
  const paint = paints.findLast((item) => item.visible && item.type === 'SOLID' && (item.opacity ?? 1) * (item.color.a ?? 1) > minAlpha)
  return paint ? { ...paint.color, a: 1 } : null
}
const sameColor = (a: Color, b: Color) =>
  Math.abs(a.r - b.r) < 0.02 && Math.abs(a.g - b.g) < 0.02 && Math.abs(a.b - b.b) < 0.02

function containerBackground(graph: SceneGraph, containerId?: string): Color | null {
  for (let node = containerId ? graph.getNode(containerId) : undefined; node && node.type !== 'CANVAS'; node = node.parentId ? graph.getNode(node.parentId) : undefined) {
    const fill = solidColor(node.fills, 0.5)
    if (fill) return fill
  }
  return null
}

/** Visible solid colour painted beneath `point`, walking top-to-bottom through clips and filled shapes. */
function surfaceColorAt(graph: SceneGraph, pageId: string, point: CanvasPoint): Color | null {
  const layers: { color: Color; alpha: number }[] = []
  let stop = false
  const visit = (node: SceneNode, groupOpacity: number) => {
    if (stop || node.internalOnly || !node.visible) return
    const opacity = groupOpacity * node.opacity
    if (opacity <= 0) return
    if (node.id !== pageId && clipsChildren(node) && !isPointInNode(graph, node.id, point.x, point.y)) return
    if (node.type !== 'BOOLEAN_OPERATION') {
      const children = paintOrder(node)
      for (let i = children.length - 1; i >= 0; i--) {
        const child = graph.getNode(children[i]!)
        if (child) visit(child, opacity)
        if (stop) return
      }
    }
    if (node.id === pageId || node.isMask || node.type === 'GROUP' || node.type === 'TEXT') return
    const fills = node.fills.filter(paintShows)
    if (!fills.length || !isPointInNode(graph, node.id, point.x, point.y)) return
    if (hitsShape(graph, node, point.x, point.y, 0) === false) return
    for (let i = fills.length - 1; i >= 0; i--) {
      const fill = fills[i]!
      if (fill.type !== 'SOLID') {
        if ((fill.opacity ?? 1) * opacity >= 0.5) { stop = true; return }
        continue
      }
      const alpha = Math.min(1, (fill.opacity ?? 1) * (fill.color.a ?? 1) * opacity)
      if (alpha <= 0) continue
      layers.push({ color: fill.color, alpha })
      if (alpha >= 0.99) { stop = true; return }
    }
  }
  const page = graph.getNode(pageId)
  if (page) visit(page, 1)
  if (!layers.length) return null
  let coverage = 0
  let result: Color = { ...WHITE }
  for (let i = layers.length - 1; i >= 0; i--) {
    const { color, alpha } = layers[i]!
    result = coverage === 0 && alpha >= 0.99 ? { ...color, a: 1 } : compositeOver(color, result, alpha)
    coverage = alpha + coverage * (1 - alpha)
  }
  return coverage > 0.5 ? result : null
}

function surfaceColorForBox(graph: SceneGraph, pageId: string, point: CanvasPoint, size?: { width: number; height: number }): Color | null {
  const xs = size && size.width > 0 ? [point.x, point.x - size.width / 4, point.x + size.width / 4] : [point.x]
  const ys = size && size.height > 0 ? [point.y, point.y - size.height / 4, point.y + size.height / 4] : [point.y]
  const points = xs.flatMap((x) => ys.map((y) => ({ x, y })))
  const samples = points.map((sample) => surfaceColorAt(graph, pageId, sample))
  let best = samples[0] ?? null
  let bestCount = 0
  for (const candidate of samples) {
    const count = samples.filter((other) => (candidate === null ? other === null : other !== null && sameColor(candidate, other))).length
    if (count > bestCount) { best = candidate; bestCount = count }
  }
  return best
}

function iconSampleBox(icon: IconData, point: CanvasPoint): { point: CanvasPoint; size: { width: number; height: number } } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const path of icon.paths) {
    for (const vertex of path.vectorNetwork.vertices) {
      if (vertex.x < minX) minX = vertex.x
      if (vertex.y < minY) minY = vertex.y
      if (vertex.x > maxX) maxX = vertex.x
      if (vertex.y > maxY) maxY = vertex.y
    }
  }
  if (!Number.isFinite(minX)) return { point, size: { width: ELEMENT_ICON_SIZE, height: ELEMENT_ICON_SIZE } }
  const scale = ELEMENT_ICON_SIZE / Math.max(icon.width || ELEMENT_ICON_SIZE, icon.height || ELEMENT_ICON_SIZE)
  const left = point.x - ELEMENT_ICON_SIZE / 2
  const top = point.y - ELEMENT_ICON_SIZE / 2
  return {
    point: { x: left + ((minX + maxX) / 2) * scale, y: top + ((minY + maxY) / 2) * scale },
    size: { width: (maxX - minX) * scale, height: (maxY - minY) * scale },
  }
}

export function iconLabel(name: string): string {
  const raw = (name.includes(':') ? name.slice(name.indexOf(':') + 1) : name).replaceAll('-', ' ')
  return raw ? raw[0]!.toUpperCase() + raw.slice(1) : name
}

export function elementColor(editor: Editor, containerId?: string, point?: CanvasPoint, size?: { width: number; height: number }): Color {
  const selected = editor.getSelectedNode()
  const background = point ? surfaceColorForBox(editor.graph, editor.state.currentPageId, point, size) : containerBackground(editor.graph, containerId)
  const visible = (color: Color | null) => (color && (!background || !sameColor(color, background)) ? color : null)
  const fallback = (): Color =>
    !background || contrastRatio(ELEMENT_ACCENT, background) >= 3 ? { ...ELEMENT_ACCENT } : { ...readableForeground(background) }
  if (selected) {
    const tinted = readIcon(selected) ? iconColor(editor.graph, selected) : null
    if (tinted) return visible({ ...tinted, a: 1 }) ?? fallback()
    // Skip fills that match the visible surface beneath the insertion, and neutral decorative frames that carry their colour on strokes.
    const fill = selected.id === containerId ? null : visible(solidColor(selected.fills))
    const strokeColor = visible(solidColor(selected.strokes))
    const found = selected.type === 'FRAME' && fill && (sameColor(fill, WHITE) || sameColor(fill, BLACK)) && strokeColor ? strokeColor : (fill ?? strokeColor)
    if (found) return found
  }
  return fallback()
}

function containsVisiblePoint(graph: SceneGraph, pageId: string, nodeId: string, point: CanvasPoint): boolean {
  if (!isPointInNode(graph, nodeId, point.x, point.y)) return false
  let current = graph.getNode(nodeId)
  while (current && current.id !== pageId) {
    if (current.locked || !current.visible) return false
    if (current.id !== nodeId && clipsChildren(current) && !isPointInNode(graph, current.id, point.x, point.y)) return false
    current = current.parentId ? graph.getNode(current.parentId) : undefined
  }
  return current?.id === pageId
}

function placement(editor: Editor, width: number, height: number, at?: CanvasPoint) {
  const viewport = editor.getViewportSize()
  const point = at ?? editor.screenToCanvas(viewport.width / 2, viewport.height / 2)
  const pageId = editor.state.currentPageId
  let parentId = pageId
  const entered = editor.state.enteredContainerId
  const enteredTarget = entered && editor.graph.getNode(entered) ? editor.acceptingParent(entered) : null
  if (enteredTarget && enteredTarget !== pageId && editor.acceptsChildren(enteredTarget)
    && containsVisiblePoint(editor.graph, pageId, enteredTarget, point)) {
    parentId = enteredTarget
  } else {
    const children = editor.graph.getChildren(pageId)
    for (let i = children.length - 1; i >= 0; i--) {
      const child = children[i]!
      if (child.type !== 'FRAME' || !child.visible || child.locked || readIcon(child) || !editor.acceptsChildren(child.id)) continue
      if (isPointInNode(editor.graph, child.id, point.x, point.y)) { parentId = child.id; break }
    }
  }
  const parent = parentId === pageId ? undefined : editor.graph.getNode(parentId)
  const toParent = parent && Matrix.invert(getWorldMatrix(parent, editor.graph))
  const local = toParent ? Matrix.mapPoint(toParent, point) : point
  return {
    point,
    parentId: toParent ? parentId : pageId,
    x: Math.round(local.x - width / 2), y: Math.round(local.y - height / 2),
    layoutPositioning: (toParent && parent && parent.layoutMode !== 'NONE' ? 'ABSOLUTE' : undefined) as 'ABSOLUTE' | undefined,
  }
}

function commitNode(editor: Editor, label: string, ownStep: boolean, parentId: string, create: (parentId: string) => SceneNode): string {
  const id = editor.recordEdit({ label: `Add ${label}`, selection: 'restore', ownStep }, () => {
    const resolvedParent = editor.acceptsChildren(parentId) ? parentId : editor.acceptingParent(parentId)
    const scope = slotScope(editor.graph, resolvedParent)
    if (scope.kind === 'slot') claimSlotContent(editor.graph, scope)
    const node = create(resolvedParent)
    putOnTop(editor, [node.id])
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
  const interior = contrastRatio(color, WHITE) >= 3 ? WHITE : BLACK
  const specs: Record<FrameKind, { frame: Partial<SceneNode>; parts: Array<[NodeType, Partial<SceneNode>]> }> = {
    phone: {
      frame: { cornerRadius: 36, clipsContent: true, fills: [solid(color)] },
      parts: [
        ['RECTANGLE', { name: 'Screen', x: 12, y: 12, width: 236, height: 496, cornerRadius: 26, fills: [solid(interior)] }],
        ['RECTANGLE', { name: 'Top bar', x: 92, y: 24, width: 76, height: 18, cornerRadius: 9, fills: [solid(color)] }],
        ['RECTANGLE', { name: 'Home indicator', x: 88, y: 492, width: 84, height: 4, cornerRadius: 2, fills: [solid(color, 0.35)] }],
      ],
    },
    browser: {
      frame: { cornerRadius: 12, clipsContent: true, fills: [solid(interior)], strokes: [stroke(color, 2)] },
      parts: [
        ['RECTANGLE', { name: 'Title bar', x: 0, y: 0, width: 480, height: 36, fills: [solid(color)] }],
        ...[14, 30, 46].map((x): [NodeType, Partial<SceneNode>] => ['ELLIPSE', { name: 'Window control', x, y: 13, width: 10, height: 10, fills: [solid(interior, 0.85)] }]),
        ['RECTANGLE', { name: 'Address bar', x: 72, y: 8, width: 320, height: 20, cornerRadius: 10, fills: [solid(interior, 0.25)] }],
        ['RECTANGLE', { name: 'Content', x: 0, y: 36, width: 480, height: 284, fills: [solid(interior)] }],
      ],
    },
    'photo-print': {
      frame: { cornerRadius: 4, clipsContent: true, fills: [solid(interior)], strokes: [stroke(color, 2)] },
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
  endEdits(editor); editor.setTool('SELECT')
  const target = placement(editor, meta.width, meta.height, at)
  const base: Partial<SceneNode> = {
    name: meta.label, x: target.x, y: target.y, width: meta.width, height: meta.height,
    ...(target.layoutPositioning ? { layoutPositioning: target.layoutPositioning } : {}),
  }
  return commitNode(editor, meta.label, false, target.parentId, (parentId) => make(elementColor(editor, parentId, target.point, meta), base, parentId))
}

export const insertShape = (editor: Editor, kind: ShapeKind, at?: CanvasPoint): string =>
  insertGeometry(editor, SHAPES.find((shape) => shape.id === kind)!, at, (color, base, parentId) => createShapeNode(editor, kind, color, base, parentId))

export const insertFrame = (editor: Editor, kind: FrameKind, at?: CanvasPoint): string =>
  insertGeometry(editor, FRAMES.find((frame) => frame.id === kind)!, at, (color, base, parentId) => createFrameNode(editor, kind, color, base, parentId))

export async function insertIcon(editor: Editor, name: string, at?: CanvasPoint): Promise<string | null> {
  const graph = editor.graph
  const pageId = editor.state.currentPageId
  const viewport = editor.getViewportSize()
  const point = at ?? editor.screenToCanvas(viewport.width / 2, viewport.height / 2)
  const icon = (await editor.iconProvider.icons([name], ELEMENT_ICON_SIZE)).get(name)
  if (!icon || !icon.paths.length) throw new Error(`Icon “${name}” not found`)
  if (editor.graph !== graph || editor.state.currentPageId !== pageId) return null
  endEdits(editor); editor.setTool('SELECT')
  const target = placement(editor, ELEMENT_ICON_SIZE, ELEMENT_ICON_SIZE, point)
  const sample = iconSampleBox(icon, target.point)
  return commitNode(editor, iconLabel(name), true, target.parentId, (parentId) =>
    placeIcon(editor.graph, parentId, icon, {
      size: ELEMENT_ICON_SIZE, color: elementColor(editor, parentId, sample.point, sample.size),
      overrides: { x: target.x, y: target.y, ...(target.layoutPositioning && parentId === target.parentId ? { layoutPositioning: target.layoutPositioning } : {}) },
    }))
}

const ICON_ID_PATTERN = /^lucide:[a-z0-9-]+$/

export function isKnownIconSync(editor: Editor, id: string): boolean | null {
  if (id.length > 128 || !ICON_ID_PATTERN.test(id)) return false
  return editor.iconProvider === bundledIcons ? hasLoadedLucideIcon(id) : null
}

export async function isKnownIcon(editor: Editor, id: string): Promise<boolean> {
  const known = isKnownIconSync(editor, id)
  if (known !== null) return known
  if (editor.iconProvider === bundledIcons) return hasLucideIcon(await loadLucide(), id.slice(7))
  return Boolean((await editor.iconProvider.icons([id], ELEMENT_ICON_SIZE)).get(id)?.paths.length)
}

export const insertElement = (editor: Editor, request: ElementRequest, at?: CanvasPoint): Promise<string | null> | string =>
  request.kind === 'shape' ? insertShape(editor, request.id, at)
    : request.kind === 'frame' ? insertFrame(editor, request.id, at) : insertIcon(editor, request.id, at)

type SearchEntry = { name: string; parts: Set<string>; tagWords: Set<string>; terms: string }
const defaultIconSearch = bundledIcons.search
// @iconify-json/lucide ships an empty metadata.json without Lucide's per-icon tags, so keep common tags here.
const ICON_TAGS: Readonly<Record<string, string>> = {
  heart: 'love like favorite romance emotion', mail: 'email envelope inbox message letter contact',
  'mail-open': 'email envelope read inbox', 'mail-plus': 'email compose new', 'mail-check': 'email sent',
  house: 'home building residence', star: 'favorite rating review', check: 'done tick ok confirm yes',
  x: 'close cancel cross dismiss', plus: 'add new create', minus: 'subtract remove',
  phone: 'call telephone contact mobile', 'map-pin': 'location address place marker gps',
  calendar: 'date schedule event', clock: 'time watch hour alarm', camera: 'photo picture snapshot',
  image: 'photo picture gallery media', sun: 'light day weather bright', moon: 'night dark sleep',
  cloud: 'weather sky storage', flame: 'fire hot trending', award: 'trophy prize badge medal winner',
  bookmark: 'save favorite read later', globe: 'world web internet earth', search: 'find magnify lookup',
  trash: 'delete bin remove garbage', user: 'person account profile avatar', users: 'people team group',
  'shopping-cart': 'shop buy store checkout', 'shopping-bag': 'shop buy retail',
  'credit-card': 'pay payment money billing', 'dollar-sign': 'money price cost cash',
  music: 'audio song note sound', play: 'video start media', lock: 'secure private password security',
  shield: 'security protect safe', bell: 'notification alert alarm', message: 'chat comment talk',
  'share-2': 'share social forward', download: 'save export', upload: 'import send',
  settings: 'gear cog preferences config', sparkles: 'magic shine highlight', gift: 'present birthday reward',
  coffee: 'drink cafe cup', utensils: 'food restaurant eat dining', car: 'auto drive vehicle',
  plane: 'flight travel trip airplane', 'graduation-cap': 'education school study',
  briefcase: 'work job business office', chart: 'graph analytics stats', smile: 'happy emoji face',
  'thumbs-up': 'like approve yes', zap: 'lightning fast energy bolt', tag: 'label price category',
  link: 'url chain hyperlink', file: 'document doc page note', folder: 'directory files',
  send: 'submit paper-plane message', compass: 'explore navigate', flag: 'report milestone',
  crown: 'king royal vip', leaf: 'nature eco plant', wifi: 'internet network wireless',
  printer: 'print paper', scissors: 'cut trim', pencil: 'edit write draw', eye: 'view show visible',
  info: 'about details', 'circle-question-mark': 'help question faq support',
  'triangle-exclamation-point': 'warning caution danger alert',
}
let lucideIndex: Promise<SearchEntry[]> | undefined
const loadLucideIndex = () => (lucideIndex ??= loadLucide()
  .then((set) => {
    const aliases = new Map<string, string[]>()
    for (const [alias, { parent }] of Object.entries(set.aliases ?? {})) aliases.set(parent, [...(aliases.get(parent) ?? []), alias])
    return Object.keys(set.icons).map((name) => {
      const parts = name.split('-')
      const inheritedTags: string[] = []
      for (let i = 0; i < parts.length; i++) {
        let slice = parts[i]!
        for (let j = i; j < parts.length; j++) {
          if (j > i) slice += `-${parts[j]}`
          const tags = Object.hasOwn(ICON_TAGS, slice) ? ICON_TAGS[slice] : undefined
          if (tags) inheritedTags.push(...tags.split(' '))
        }
      }
      const extra = [...(aliases.get(name) ?? []), ...inheritedTags]
      return { name, parts: new Set(parts), tagWords: new Set(extra.flatMap((token) => token.split('-'))), terms: [name, ...extra].join(' ') }
    })
  })
  .catch((error) => { lucideIndex = undefined; throw error }))

export async function searchIcons(editor: Editor, query: string, limit = 64): Promise<{ icons: string[]; total: number }> {
  const term = query.trim()
  if (!term) return { icons: [...FEATURED_ICONS], total: FEATURED_ICONS.length }
  if (editor.iconProvider !== bundledIcons || editor.iconProvider.search !== defaultIconSearch) {
    const result = await editor.iconProvider.search(term, { prefix: 'lucide', limit })
    return { icons: result.icons, total: result.total }
  }
  const words = term.toLowerCase().split(/[\s-]+/).filter(Boolean)
  const joined = words.join('-')
  const score = (entry: SearchEntry) =>
    entry.name === joined ? 0
      : entry.name.startsWith(joined) ? 1
        : words.every((word) => entry.parts.has(word)) ? 2
          : words.every((word) => entry.parts.has(word) || entry.tagWords.has(word)) ? 3
            : words.every((word) => entry.name.includes(word)) ? 4 : 5
  const matches = (await loadLucideIndex())
    .filter((entry) => words.every((word) => entry.terms.includes(word)))
    .sort((a, b) => score(a) - score(b) || a.parts.size - b.parts.size || a.name.localeCompare(b.name))
  return { icons: matches.slice(0, limit).map(({ name }) => `lucide:${name}`), total: matches.length }
}
