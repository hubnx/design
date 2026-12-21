// @vitest-environment vue-client
// Rule: shapes, frames and bundled Lucide icons insert one selected undoable node by click, Enter or drag,
// following selection or accent colour, with search over bundled icons and zero network requests.
import { createRenderer, defineComponent, h, nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createDesignEditor, provideEditor } from './index.ts'
import {
  ELEMENT_ACCENT, FRAMES, SHAPES, insertFrame, insertIcon, insertShape, searchIcons,
  type FrameKind, type ShapeKind,
} from './elements.ts'
import ElementsPanel from '../editor/ElementsPanel.vue'

let fetchSpy: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchSpy = vi.fn(() => { throw new Error('Unexpected network request') })
  vi.stubGlobal('fetch', fetchSpy)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('shapes, frames and icons engine insertion', () => {
  test.each(SHAPES.map((shape) => shape.id))('shape %s inserts one selected node at view centre with one undo step', (kind: ShapeKind) => {
    const { editor, page } = createDesignEditor()
    editor.setViewportSize(800, 600)
    editor.state.panX = 40
    editor.state.zoom = 2

    const id = insertShape(editor, kind)
    const node = editor.graph.getNode(id)!
    expect(editor.graph.getChildren(page.id)).toHaveLength(1)
    expect([...editor.state.selectedIds]).toEqual([id])
    // Viewport centre (400, 300) at panX=40, zoom=2 is canvas (180, 150).
    expect(node.x).toBe(Math.round(180 - node.width / 2))
    expect(node.y).toBe(Math.round(150 - node.height / 2))

    if (kind === 'line' || kind === 'arrow') {
      expect(node.strokes[0]?.color).toEqual(ELEMENT_ACCENT)
      if (kind === 'arrow') {
        expect(node.type).toBe('VECTOR')
        expect(node.vectorNetwork?.vertices[0]?.strokeCap).toBe('NONE')
        expect(node.vectorNetwork?.vertices[1]?.strokeCap).toBe('ARROW_LINES')
      }
    } else {
      expect(node.fills[0]?.color).toEqual(ELEMENT_ACCENT)
      if (kind === 'rounded-rectangle') expect(node.cornerRadius).toBe(24)
      if (kind === 'triangle') expect(node.pointCount).toBe(3)
      if (kind === 'star') expect(node.pointCount).toBe(5)
    }

    editor.undoAction()
    expect(editor.graph.getChildren(page.id)).toHaveLength(0)
    expect(editor.state.selectedIds.size).toBe(0)
    editor.redoAction()
    expect(editor.graph.getChildren(page.id)).toHaveLength(1)
    expect([...editor.state.selectedIds]).toEqual([id])
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  test.each(FRAMES.map((frame) => frame.id))('frame %s inserts one selected frame of shapes with one undo step', (kind: FrameKind) => {
    const { editor, page } = createDesignEditor()
    const id = insertFrame(editor, kind)
    const frame = editor.graph.getNode(id)!
    expect(frame.type).toBe('FRAME')
    expect(editor.graph.getChildren(frame.id).length).toBeGreaterThan(0)
    expect(editor.graph.getChildren(page.id)).toHaveLength(1)
    expect([...editor.state.selectedIds]).toEqual([id])

    editor.undoAction()
    expect(editor.graph.getChildren(page.id)).toHaveLength(0)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  test('icon inserts one selected node from the bundle with one undo step and no network request', async () => {
    const { editor, page } = createDesignEditor()
    editor.setViewportSize(800, 600)

    const id = await insertIcon(editor, 'lucide:heart')
    expect(id).toBeTruthy()
    const frame = editor.graph.getNode(id!)!
    expect(frame.type).toBe('FRAME')
    expect(editor.graph.getChildren(frame.id).length).toBeGreaterThan(0)
    expect(editor.graph.getChildren(page.id)).toHaveLength(1)
    expect([...editor.state.selectedIds]).toEqual([id])
    expect(frame.x).toBe(400 - 32)
    expect(frame.y).toBe(300 - 32)

    editor.undoAction()
    expect(editor.graph.getChildren(page.id)).toHaveLength(0)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  test('colour follows the selection fill, stroke or icon tint, falling back to accent', async () => {
    const { editor, page } = createDesignEditor()
    const teal = { r: 0.1, g: 0.6, b: 0.7, a: 1 }
    const seed = editor.graph.createNode('RECTANGLE', page.id, {
      x: 0, y: 0, width: 40, height: 40,
      fills: [{ type: 'SOLID', color: teal, opacity: 1, visible: true }],
    })
    editor.select([seed.id])

    const shapeId = insertShape(editor, 'ellipse')
    expect(editor.graph.getNode(shapeId)!.fills[0]?.color).toEqual(teal)

    const lineId = insertShape(editor, 'line')
    expect(editor.graph.getNode(lineId)!.strokes[0]?.color).toEqual(teal)

    // Selecting the stroked line carries its colour into a placed icon.
    const iconId = await insertIcon(editor, 'lucide:star')
    const iconPath = editor.graph.getChildren(iconId!)[0]!
    expect(iconPath.strokes[0]?.color).toEqual(teal)

    // Dropping into an auto-layout artboard while it is selected keeps accent rather than copying white background.
    const board = editor.graph.createNode('FRAME', page.id, {
      x: 0, y: 0, width: 1080, height: 1080, layoutMode: 'VERTICAL',
      fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 }, opacity: 1, visible: true }],
    })
    editor.select([board.id])
    const placedId = insertShape(editor, 'rectangle', { x: 540, y: 540 })
    const placed = editor.graph.getNode(placedId)!
    expect(placed.parentId).toBe(board.id)
    expect(placed.layoutPositioning).toBe('ABSOLUTE')
    expect(placed.fills[0]?.color).toEqual(ELEMENT_ACCENT)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  test('search finds "arrow", "heart" and Lucide aliases from the local bundle without fetching', async () => {
    const { editor } = createDesignEditor()
    const arrows = await searchIcons(editor, 'arrow')
    const hearts = await searchIcons(editor, 'heart')
    const homes = await searchIcons(editor, 'home')

    expect(arrows.icons.some((name) => name.includes('arrow'))).toBe(true)
    expect(arrows.icons[0]).toMatch(/^lucide:arrow/)
    expect(hearts.icons[0]).toBe('lucide:heart')
    expect(homes.icons).toContain('lucide:house')
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

type VNodeMock = { tag?: string; text?: string; children: VNodeMock[]; [key: string]: unknown }

function findAll(root: VNodeMock, predicate: (node: VNodeMock) => boolean): VNodeMock[] {
  const out: VNodeMock[] = []
  if (predicate(root)) out.push(root)
  for (const child of root.children) out.push(...findAll(child, predicate))
  return out
}

function mountPanel(canvasRect = { left: 100, top: 50 }) {
  const { editor, page } = createDesignEditor()
  editor.setViewportSize(800, 600)
  const canvasListeners = new Map<string, Set<EventListener>>()
  const canvasHost = {
    querySelector: () => null,
    getBoundingClientRect: () => canvasRect,
    addEventListener(type: string, fn: EventListener) {
      const set = canvasListeners.get(type) ?? new Set()
      set.add(fn)
      canvasListeners.set(type, set)
    },
    removeEventListener(type: string, fn: EventListener) { canvasListeners.get(type)?.delete(fn) },
  }
  vi.stubGlobal('document', { getElementById: (id: string) => (id === 'canvas' ? canvasHost : null) })

  const root: VNodeMock = { tag: 'root', children: [] }
  const onClose = vi.fn()
  const renderer = createRenderer<VNodeMock, VNodeMock>({
    createElement: (tag) => ({ tag, children: [], addEventListener() {}, removeEventListener() {} }),
    patchProp(el, key, _, value) { el[key] = value },
    setElementText(el, text) { el.text = text },
    createText: (text) => ({ text, children: [] }),
    createComment: () => ({ children: [] }),
    setText(node, text) { node.text = text },
    insert(child, parent, anchor) {
      const existing = parent.children.indexOf(child)
      if (existing >= 0) parent.children.splice(existing, 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index >= 0) parent.children.splice(index, 0, child)
      else parent.children.push(child)
      child.parent = parent
    },
    remove(child) {
      const parent = child?.parent as VNodeMock | undefined
      if (!parent) return
      const index = parent.children.indexOf(child)
      if (index >= 0) parent.children.splice(index, 1)
      child.parent = undefined
    },
    parentNode: (node) => (node?.parent as VNodeMock | null) ?? null,
    nextSibling(node) {
      const parent = node?.parent as VNodeMock | undefined
      const index = parent ? parent.children.indexOf(node) : -1
      return index >= 0 ? (parent!.children[index + 1] ?? null) : null
    },
  })

  const Host = defineComponent({
    setup() {
      provideEditor(editor)
      return () => h(ElementsPanel, { canvasReady: true, onClose })
    },
  })
  const app = renderer.createApp(Host)
  app.mount(root)

  const section = (title: string) => findAll(root, (node) => node.tag === 'section' && node['aria-label'] === title)[0]!
  const button = (label: string, within: VNodeMock = root) =>
    findAll(within, (node) => node.tag === 'button' && node['aria-label'] === label)[0]!
  const dispatchCanvas = (type: string, event: Record<string, unknown>) => {
    for (const fn of canvasListeners.get(type) ?? []) fn(event as unknown as Event)
  }
  return { app, editor, page, root, section, button, dispatchCanvas, onClose }
}

describe('ElementsPanel click, keyboard, search and drag', () => {
  test('click, Enter and drag insert shapes, icons and frames undoably with bundled search previews', async () => {
    const { app, editor, page, root, section, button, dispatchCanvas, onClose } = mountPanel()
    try {
      await vi.waitFor(() => expect(button('Heart', section('Icons'))).toBeDefined(), { timeout: 10_000 })

      // Click inserts shape centred in the viewport.
      ;(button('Rectangle', section('Shapes')).onClick as (e: { detail: number }) => void)({ detail: 1 })
      expect(editor.getSelectedNode()).toMatchObject({ type: 'RECTANGLE', x: 320, y: 240 })
      editor.undoAction()
      expect(editor.graph.getChildren(page.id)).toHaveLength(0)

      // Keyboard activation (Enter on button triggers click with detail === 0) inserts frame centred in the viewport.
      ;(button('Phone', section('Frames')).onClick as (e: { detail: number }) => void)({ detail: 0 })
      expect(editor.getSelectedNode()).toMatchObject({ type: 'FRAME', name: 'Phone', x: 270, y: 40 })
      editor.undoAction()
      expect(editor.graph.getChildren(page.id)).toHaveLength(0)

      // Click inserts bundled icon centred in the viewport.
      ;(button('Heart', section('Icons')).onClick as (e: { detail: number }) => void)({ detail: 1 })
      await vi.waitFor(() => expect(editor.graph.getChildren(page.id)).toHaveLength(1), { timeout: 10_000 })
      expect(editor.getSelectedNode()).toMatchObject({ type: 'FRAME', x: 400 - 32, y: 300 - 32 })
      editor.undoAction()
      expect(editor.graph.getChildren(page.id)).toHaveLength(0)

      // Search filters to "arrow" and loads bundled SVG previews.
      const searchInput = findAll(root, (node) => node.tag === 'input' && node.type === 'search')[0]!
      ;(searchInput.onInput as (event: { target: { value: string } }) => void)({ target: { value: 'arrow' } })
      await vi.waitFor(() => {
        const iconButtons = findAll(section('Icons'), (node) => node.tag === 'button' && String(node['aria-label'] ?? '').startsWith('Arrow '))
        expect(iconButtons.length).toBeGreaterThan(0)
        const glyph = findAll(iconButtons[0]!, (node) => node.class === 'element-glyph')[0]!
        expect(String(glyph.innerHTML ?? '')).toContain('<svg')
      }, { timeout: 10_000 })

      // Drag icon from panel and drop at screen (350, 250) with canvas at (100, 50) -> canvas (250, 200).
      const arrowIcon = findAll(section('Icons'), (node) => node.tag === 'button' && String(node['aria-label'] ?? '').startsWith('Arrow '))[0]!
      const makeTransfer = () => {
        const store = new Map<string, string>()
        return {
          effectAllowed: '', dropEffect: '',
          get types() { return [...store.keys()] },
          setData: (type: string, value: string) => store.set(type, value),
          getData: (type: string) => store.get(type) ?? '',
        }
      }
      const dragDrop = (tile: VNodeMock, clientX: number, clientY: number) => {
        const dataTransfer = makeTransfer()
        ;(tile.onDragstart as (e: unknown) => void)({ dataTransfer })
        const dragOver = { dataTransfer, preventDefault: vi.fn() }
        dispatchCanvas('dragover', dragOver)
        expect(dragOver.preventDefault).toHaveBeenCalledOnce()
        expect(dataTransfer.dropEffect).toBe('copy')
        dispatchCanvas('drop', { dataTransfer, clientX, clientY, preventDefault: vi.fn(), stopPropagation: vi.fn() })
      }

      dragDrop(arrowIcon, 350, 250)
      await vi.waitFor(() => expect(editor.graph.getChildren(page.id)).toHaveLength(1), { timeout: 10_000 })
      expect(editor.getSelectedNode()).toMatchObject({ type: 'FRAME', x: 250 - 32, y: 200 - 32 })
      editor.undoAction()
      expect(editor.graph.getChildren(page.id)).toHaveLength(0)

      // Clear search, then drag a shape and a frame to explicit drop coordinates.
      ;(searchInput.onInput as (event: { target: { value: string } }) => void)({ target: { value: '' } })
      await nextTick()
      dragDrop(button('Star', section('Shapes')), 400, 300)
      expect(editor.getSelectedNode()).toMatchObject({ type: 'STAR', x: 300 - 80, y: 250 - 80 })
      editor.undoAction()
      expect(editor.graph.getChildren(page.id)).toHaveLength(0)

      dragDrop(button('Photo print', section('Frames')), 500, 350)
      expect(editor.getSelectedNode()).toMatchObject({ type: 'FRAME', name: 'Photo print', x: 400 - 150, y: 300 - 180 })
      editor.undoAction()
      expect(editor.graph.getChildren(page.id)).toHaveLength(0)

      // Escape closes the panel.
      const panel = findAll(root, (node) => node.id === 'easy-elements-panel')[0]!
      ;(panel.onKeydown as (e: { key: string; stopPropagation: () => void }) => void)({ key: 'Escape', stopPropagation: vi.fn() })
      await nextTick()
      expect(onClose).toHaveBeenCalledOnce()
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      app.unmount()
    }
  })
})
