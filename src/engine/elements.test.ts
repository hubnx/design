// @vitest-environment vue-client
// Rule: shapes, frames and bundled Lucide icons insert one selected undoable node by click, Enter or drag,
// following selection or accent colour, with search over bundled icons and zero network requests.
import { readFileSync } from 'node:fs'
import { createRenderer, defineComponent, h, nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import Matrix from '@open-pencil/scene-graph/matrix'
import { paintOrder } from '@open-pencil/scene-graph/layout'
import { createSlotProperty, ownsSlotContent } from '@open-pencil/scene-graph/slots'
import { PNG } from 'pngjs'
import { createDesignEditor, downloadDimensions, exportDesign, openFigBytes, provideEditor, serializeDocument, useEditorKeyboard } from './index.ts'
import { bundledIcons } from './icons.ts'
import {
  ELEMENT_ACCENT, FRAMES, SHAPES, insertFrame, insertIcon, insertShape, isKnownIcon, searchIcons,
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

    const shapeId = insertShape(editor, 'ellipse', { x: 200, y: 200 })
    expect(editor.graph.getNode(shapeId)!.fills[0]?.color).toEqual(teal)

    const lineId = insertShape(editor, 'line', { x: 400, y: 200 })
    expect(editor.graph.getNode(lineId)!.strokes[0]?.color).toEqual(teal)

    // Selecting the stroked line carries its colour into a placed icon on open canvas.
    const iconId = await insertIcon(editor, 'lucide:star', { x: 600, y: 200 })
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

  test('search finds "arrow", "heart", Lucide aliases and tags ("love", "email") without fetching', async () => {
    const { editor } = createDesignEditor()
    const arrows = await searchIcons(editor, 'arrow')
    const hearts = await searchIcons(editor, 'heart')
    const homes = await searchIcons(editor, 'home')
    const loves = await searchIcons(editor, 'love')
    const emails = await searchIcons(editor, 'email')

    expect(arrows.icons.some((name) => name.includes('arrow'))).toBe(true)
    expect(arrows.icons[0]).toMatch(/^lucide:arrow/)
    expect(hearts.icons[0]).toBe('lucide:heart')
    expect(homes.icons).toContain('lucide:house')
    expect(loves.icons).toContain('lucide:heart')
    expect(loves.icons[0]).toBe('lucide:heart')
    expect(emails.icons).toContain('lucide:mail')
    expect(emails.icons[0]).toBe('lucide:mail')
    const emailSearch = await searchIcons(editor, 'email search')
    expect(emailSearch.icons).toContain('lucide:mail-search')
    expect(emailSearch.icons[0]).toBe('lucide:mail-search')
    const locationSearch = await searchIcons(editor, 'location search')
    expect(locationSearch.icons).toContain('lucide:map-pin-search')
    const paymentPlus = await searchIcons(editor, 'payment plus')
    expect(paymentPlus.icons).toContain('lucide:credit-card-plus')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  test('shared icon provider keeps all 2,226 browsable Lucide icons intact', async () => {
    const all = await bundledIcons.browse('lucide')
    expect(all.length).toBe(2226)
    expect(all).toContain('lucide:music')
    expect(all).toContain('lucide:smile')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  test('entered component instances respect slot restrictions and claim editable slots across save and reopen', async () => {
    const { editor, graph, page } = createDesignEditor()
    editor.setViewportSize(800, 600)
    const component = graph.createNode('COMPONENT', page.id, { name: 'Card', x: 0, y: 0, width: 320, height: 320 })
    const header = graph.createNode('FRAME', component.id, { name: 'Header', x: 0, y: 0, width: 320, height: 80 })
    const slotDefFrame = graph.createNode('FRAME', component.id, { name: 'Body', x: 0, y: 80, width: 320, height: 240 })
    const slotDef = createSlotProperty(graph, slotDefFrame.id, 'slot-body')!
    const instance = graph.createInstance(component.id, page.id, { x: 400, y: 100 })!
    const [instHeader, instSlot] = graph.getChildren(instance.id) as [typeof header, typeof slotDefFrame]

    // Entering the instance itself or its locked non-slot child must not insert inside the instance.
    editor.state.enteredContainerId = instance.id
    const outsideFromInstance = insertShape(editor, 'rectangle', { x: 560, y: 200 })
    expect(graph.getNode(outsideFromInstance)!.parentId).toBe(page.id)

    editor.state.enteredContainerId = instHeader.id
    const outsideFromLockedChild = insertShape(editor, 'ellipse', { x: 560, y: 140 })
    expect(graph.getNode(outsideFromLockedChild)!.parentId).toBe(page.id)

    // Entering the editable slot claims it and persists across save/reopen; undo restores the slot.
    editor.state.enteredContainerId = instSlot.id
    const insideSlot = insertShape(editor, 'star', { x: 560, y: 260 })
    expect(graph.getNode(insideSlot)!.parentId).toBe(instSlot.id)
    expect(ownsSlotContent(graph, instSlot, slotDef.id)).toBe(true)

    const bytes = await serializeDocument(editor)
    const reopened = createDesignEditor()
    expect(await openFigBytes(reopened.editor, bytes)).toBe(true)
    const reopenedStars = [...reopened.editor.graph.nodes.values()].filter((node) => node.type === 'STAR')
    expect(reopenedStars).toHaveLength(1)
    expect(reopened.editor.graph.getNode(reopenedStars[0]!.parentId!)?.name).toBe('Body')

    editor.undoAction()
    expect(graph.getNode(insideSlot)).toBeUndefined()
    expect(ownsSlotContent(graph, instSlot, slotDef.id)).toBe(false)
  })

  test('dropping outside an entered clipping frame lands visibly outside it instead of clipped inside', () => {
    const { editor, graph, page } = createDesignEditor()
    editor.setViewportSize(800, 600)
    const phoneId = insertFrame(editor, 'phone', { x: 200, y: 300 })
    const phone = graph.getNode(phoneId)!
    expect(phone.clipsContent).toBe(true)
    editor.state.enteredContainerId = phoneId

    // Drop well outside the phone frame's bounds (phone covers x: 70..330, y: 40..560).
    const outsideId = insertShape(editor, 'rectangle', { x: 600, y: 300 })
    const outside = graph.getNode(outsideId)!
    expect(outside.parentId).toBe(page.id)
    expect(outside.x).toBe(600 - 80)
    expect(outside.y).toBe(300 - 60)

    // Drop inside the entered phone frame still lands inside it.
    const insideId = insertShape(editor, 'ellipse', { x: 200, y: 300 })
    expect(graph.getNode(insideId)!.parentId).toBe(phoneId)
  })

  test('placement inside rotated and reflected frames lands at the release point in world coordinates', async () => {
    const { editor, graph, page } = createDesignEditor()
    editor.setViewportSize(800, 600)

    const rotated = graph.createNode('FRAME', page.id, { x: 100, y: 100, width: 400, height: 400, rotation: 90 })
    const dropA = { x: 420, y: 180 }
    const shapeId = insertShape(editor, 'rectangle', dropA)
    const shape = graph.getNode(shapeId)!
    expect(shape.parentId).toBe(rotated.id)
    const shapeCenter = Matrix.mapPoint(getWorldMatrix(shape, graph), { x: shape.width / 2, y: shape.height / 2 })
    expect(Math.abs(shapeCenter.x - dropA.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(shapeCenter.y - dropA.y)).toBeLessThanOrEqual(1)

    const flipped = graph.createNode('FRAME', page.id, { x: 600, y: 100, width: 400, height: 400, flipX: true, flipY: true })
    const dropB = { x: 680, y: 420 }
    const iconId = await insertIcon(editor, 'lucide:heart', dropB)
    const icon = graph.getNode(iconId!)!
    expect(icon.parentId).toBe(flipped.id)
    const iconCenter = Matrix.mapPoint(getWorldMatrix(icon, graph), { x: icon.width / 2, y: icon.height / 2 })
    expect(Math.abs(iconCenter.x - dropB.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(iconCenter.y - dropB.y)).toBeLessThanOrEqual(1)
  })

  test('inserting an element ends an unfinished vector edit in its own undo step so undoing the insertion keeps the path change across reopen', async () => {
    const { editor, graph } = createDesignEditor()
    editor.setViewportSize(800, 600)

    const heartId = await insertIcon(editor, 'lucide:heart')
    const path = graph.getChildren(heartId!)[0]!
    const initialVertices = path.vectorNetwork!.vertices.length
    expect(initialVertices).toBeGreaterThan(2)

    editor.enterNodeEditMode(path.id)
    editor.nodeEditSelectVertex(0, false)
    editor.nodeEditDeleteSelected()
    expect(editor.state.nodeEditState?.vertices).toHaveLength(initialVertices - 1)

    const starId = insertShape(editor, 'star')
    expect(editor.state.nodeEditState).toBeNull()
    expect(editor.undo.peekUndo()?.label).toBe('Add Star')

    editor.undoAction()
    expect(graph.getNode(starId)).toBeUndefined()
    expect(graph.getNode(path.id)?.vectorNetwork?.vertices).toHaveLength(initialVertices - 1)

    const bytes = await serializeDocument(editor)
    const reopened = createDesignEditor()
    expect(await openFigBytes(reopened.editor, bytes)).toBe(true)
    const reopenedPath = [...reopened.editor.graph.nodes.values()].find((node) => node.type === 'VECTOR')!
    expect(reopenedPath.vectorNetwork?.vertices).toHaveLength(initialVertices - 1)
  })

  test.each([
    ['browser', 'star'],
    ['photo-print', 'heart'],
  ] as const)('after adding %s on a blank Instagram post, dragging %s onto unused white space stays visible in exported PNG', async (frameKind, elementKind) => {
    const { editor, graph } = createDesignEditor()
    editor.setViewportSize(1080, 1080)
    editor.createShape('FRAME', 0, 0, 1080, 1080)
    insertFrame(editor, frameKind, { x: 540, y: 540 })

    const before = PNG.sync.read(Buffer.from((await exportDesign(editor, { format: 'png', scope: 'page', scale: 0.25 })).data as Uint8Array))
    const placedId = elementKind === 'star'
      ? insertShape(editor, 'star', { x: 120, y: 120 })
      : (await insertIcon(editor, 'lucide:heart', { x: 120, y: 120 }))!
    const placed = graph.getNode(placedId)!
    const placedColor = elementKind === 'star'
      ? placed.fills[0]?.color
      : graph.getChildren(placed.id)[0]?.strokes[0]?.color
    expect(placedColor).toEqual(ELEMENT_ACCENT)

    const after = PNG.sync.read(Buffer.from((await exportDesign(editor, { format: 'png', scope: 'page', scale: 0.25 })).data as Uint8Array))
    let changedPixels = 0
    for (let i = 0; i < before.data.length; i += 4) {
      if (before.data[i] !== after.data[i] || before.data[i + 1] !== after.data[i + 1] || before.data[i + 2] !== after.data[i + 2]) changedPixels++
    }
    expect(changedPixels).toBeGreaterThan(0)
  })

  test('decorative frames preserve their custom stroke tint instead of copying their white fill even on a blank page', () => {
    const { editor, graph, page } = createDesignEditor()
    editor.setViewportSize(800, 600)
    const teal = { r: 0.1, g: 0.6, b: 0.7, a: 1 }
    const seed = graph.createNode('RECTANGLE', page.id, {
      x: 0, y: 0, width: 40, height: 40,
      fills: [{ type: 'SOLID', color: teal, opacity: 1, visible: true }],
    })
    editor.select([seed.id])
    insertFrame(editor, 'browser', { x: 200, y: 200 })

    const starId = insertShape(editor, 'star', { x: 680, y: 450 })
    expect(graph.getNode(starId)!.fills[0]?.color).toEqual(teal)
  })

  test('adding Check after Rectangle on a blank Instagram post picks a contrasting colour so the exported PNG changes', async () => {
    const { editor, graph } = createDesignEditor()
    editor.setViewportSize(1080, 1080)
    editor.createShape('FRAME', 0, 0, 1080, 1080)

    const rectId = insertShape(editor, 'rectangle')
    expect(graph.getNode(rectId)!.fills[0]?.color).toEqual(ELEMENT_ACCENT)
    const before = PNG.sync.read(Buffer.from((await exportDesign(editor, { format: 'png', scope: 'page', scale: 0.25 })).data as Uint8Array))

    const checkId = (await insertIcon(editor, 'lucide:check'))!
    const checkStroke = graph.getChildren(checkId)[0]?.strokes[0]?.color
    expect(checkStroke).toEqual({ r: 1, g: 1, b: 1, a: 1 })

    const after = PNG.sync.read(Buffer.from((await exportDesign(editor, { format: 'png', scope: 'page', scale: 0.25 })).data as Uint8Array))
    let changedPixels = 0
    for (let i = 0; i < before.data.length; i += 4) {
      if (before.data[i] !== after.data[i] || before.data[i + 1] !== after.data[i + 1] || before.data[i + 2] !== after.data[i + 2]) changedPixels++
    }
    expect(changedPixels).toBeGreaterThan(0)

    // A larger frame placed over the smaller rectangle still reads the white board beneath most of its area.
    editor.select([rectId])
    const phoneId = insertFrame(editor, 'phone')
    expect(graph.getNode(phoneId)!.fills[0]?.color).toEqual(ELEMENT_ACCENT)
  })

  test('adding Check over a centred 160 × 40 rectangle on a blank Instagram post contrasts and changes exported PNG pixels', async () => {
    const { editor, graph } = createDesignEditor()
    editor.setViewportSize(1080, 1080)
    const boardId = editor.createShape('FRAME', 0, 0, 1080, 1080)
    const bar = graph.createNode('RECTANGLE', boardId, {
      x: 540 - 80, y: 540 - 20, width: 160, height: 40,
      fills: [{ type: 'SOLID', color: ELEMENT_ACCENT, opacity: 1, visible: true }],
    })
    editor.select([bar.id])
    const before = PNG.sync.read(Buffer.from((await exportDesign(editor, { format: 'png', scope: 'page', scale: 0.25 })).data as Uint8Array))

    const checkId = (await insertIcon(editor, 'lucide:check'))!
    expect(graph.getChildren(checkId)[0]?.strokes[0]?.color).toEqual({ r: 1, g: 1, b: 1, a: 1 })

    const after = PNG.sync.read(Buffer.from((await exportDesign(editor, { format: 'png', scope: 'page', scale: 0.25 })).data as Uint8Array))
    let changedPixels = 0
    for (let i = 0; i < before.data.length; i += 4) {
      if (before.data[i] !== after.data[i] || before.data[i + 1] !== after.data[i + 1] || before.data[i + 2] !== after.data[i + 2]) changedPixels++
    }
    expect(changedPixels).toBeGreaterThan(0)
  })

  test.each(FRAMES.map((frame) => frame.id))('inserting %s onto the dark Title slide template keeps its identifying details visible in the exported PNG', async (kind: FrameKind) => {
    vi.stubGlobal('fetch', async (url: string) => {
      if (!url.startsWith('/fonts/')) throw new Error(`Unexpected network request: ${url}`)
      return new Response(readFileSync('public' + decodeURIComponent(url)))
    })
    const { editor, graph, render } = createDesignEditor()
    const source = readFileSync('templates/slide-title.jsx', 'utf8')
    await render(source)
    editor.setViewportSize(1920, 1080)

    const frameId = insertFrame(editor, kind)
    const frame = graph.getNode(frameId)!
    const exported = PNG.sync.read(Buffer.from((await exportDesign(editor, { format: 'png', scope: 'selection', scale: 0.5 })).data as Uint8Array))
    let brightPixels = 0
    let darkPixels = 0
    for (let i = 0; i < exported.data.length; i += 4) {
      if (exported.data[i + 3]! < 200) continue
      const brightness = (exported.data[i]! + exported.data[i + 1]! + exported.data[i + 2]!) / 3
      if (brightness > 220) brightPixels++
      else if (brightness < 80) darkPixels++
    }
    expect(brightPixels, `${kind} bright detail pixels`).toBeGreaterThan(0)
    expect(darkPixels, `${kind} contrasting dark interior pixels`).toBeGreaterThan(0)

    // After inserting the dark-interior frame, another element dropped onto the dark slide keeps the light tint.
    if (frame.strokes.length) {
      const starId = insertShape(editor, 'star', { x: 1500, y: 200 })
      expect(graph.getNode(starId)!.fills[0]?.color).toEqual({ r: 1, g: 1, b: 1, a: 1 })
    }
  })

  test('adding an oversized Phone frame to a blank 512 × 512 logo stays inside the design frame and keeps a 512 × 512 export', async () => {
    const { editor, graph } = createDesignEditor()
    editor.setViewportSize(512, 512)
    const logoId = editor.createShape('FRAME', 0, 0, 512, 512)

    const phoneId = insertFrame(editor, 'phone')
    expect(graph.getNode(phoneId)!.parentId).toBe(logoId)
    expect(downloadDimensions(editor, 'page', 1)).toEqual({ width: 512, height: 512 })
    const exported = PNG.sync.read(Buffer.from((await exportDesign(editor, { format: 'png', scope: 'page', scale: 1 })).data as Uint8Array))
    expect({ width: exported.width, height: exported.height }).toEqual({ width: 512, height: 512 })
  })

  test('insertions into a First on top auto-layout frame land on top of existing opaque layers', async () => {
    const { editor, graph, page } = createDesignEditor()
    editor.setViewportSize(800, 600)
    const frame = graph.createNode('FRAME', page.id, {
      x: 0, y: 0, width: 400, height: 400, layoutMode: 'VERTICAL', itemReverseZIndex: true,
    })
    const cover = graph.createNode('RECTANGLE', frame.id, {
      name: 'Cover', x: 0, y: 0, width: 400, height: 400,
      fills: [{ type: 'SOLID', color: { r: 0.2, g: 0.2, b: 0.2, a: 1 }, opacity: 1, visible: true }],
    })

    const starId = insertShape(editor, 'star', { x: 200, y: 200 })
    expect(graph.getNode(starId)!.parentId).toBe(frame.id)
    expect(paintOrder(frame).at(-1)).toBe(starId)
    expect(frame.childIds[0]).toBe(starId)

    const heartId = (await insertIcon(editor, 'lucide:heart', { x: 200, y: 200 }))!
    expect(graph.getNode(heartId)!.parentId).toBe(frame.id)
    expect(paintOrder(frame).at(-1)).toBe(heartId)
    expect(frame.childIds[0]).toBe(heartId)

    editor.undoAction()
    expect(paintOrder(frame).at(-1)).toBe(starId)
    editor.undoAction()
    expect(frame.childIds).toEqual([cover.id])
  })

  test('bundled Lucide provider clears a rejected initial import so Retry loads previews after recovery', async () => {
    let fail = true
    vi.resetModules()
    vi.doMock('@iconify-json/lucide/icons.json', async (importOriginal) => {
      if (fail) throw new Error('Lucide chunk offline')
      return importOriginal()
    })
    try {
      const { bundledIcons: freshIcons } = await import('./icons.ts')
      const { isKnownIcon: freshIsKnownIcon, isKnownIconSync: freshIsKnownIconSync } = await import('./elements.ts')
      await expect(freshIcons.previews(['lucide:heart'])).rejects.toThrow()
      fail = false
      // Before Lucide has loaded, async validation rejects inherited Object.prototype names.
      const freshEditor = { iconProvider: freshIcons } as Parameters<typeof freshIsKnownIcon>[0]
      expect(freshIsKnownIconSync(freshEditor, 'lucide:constructor')).toBeNull()
      expect(await freshIsKnownIcon(freshEditor, 'lucide:constructor')).toBe(false)
      expect((await freshIcons.icons(['lucide:constructor'], 64)).size).toBe(0)
      const loaded = await freshIcons.previews(['lucide:heart'])
      expect(loaded.get('lucide:heart')).toContain('<svg')
    } finally {
      vi.doUnmock('@iconify-json/lucide/icons.json')
      vi.resetModules()
    }
  })
})

type VNodeMock = { tag?: string; text?: string; children: VNodeMock[]; [key: string]: unknown }

function findAll(root: VNodeMock, predicate: (node: VNodeMock) => boolean): VNodeMock[] {
  const out: VNodeMock[] = []
  if (predicate(root)) out.push(root)
  for (const child of root.children) out.push(...findAll(child, predicate))
  return out
}

function textOf(node: VNodeMock | undefined): string {
  if (!node) return ''
  return (node.text ?? '') + node.children.map(textOf).join('')
}

function mountPanel(canvasRect = { left: 100, top: 50 }, withKeyboard = false) {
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
  const windowListeners = new Map<string, Set<EventListener>>()
  class FakeElement {}
  class FakeButton extends FakeElement {}
  vi.stubGlobal('Element', FakeElement)
  vi.stubGlobal('HTMLButtonElement', FakeButton)
  vi.stubGlobal('HTMLInputElement', class extends FakeElement {})
  vi.stubGlobal('HTMLTextAreaElement', class extends FakeElement {})
  vi.stubGlobal('HTMLElement', class extends FakeElement {})
  vi.stubGlobal('window', {
    addEventListener(type: string, fn: EventListener) {
      const set = windowListeners.get(type) ?? new Set()
      set.add(fn)
      windowListeners.set(type, set)
    },
    removeEventListener(type: string, fn: EventListener) { windowListeners.get(type)?.delete(fn) },
  })
  vi.stubGlobal('document', { getElementById: (id: string) => (id === 'canvas' ? canvasHost : null), activeElement: null })

  const root: VNodeMock = { tag: 'root', children: [] }
  const onClose = vi.fn()
  const renderer = createRenderer<VNodeMock, VNodeMock>({
    createElement: (tag) => {
      const base = tag === 'button' ? Object.assign(new FakeButton(), { tag, children: [] }) : { tag, children: [] }
      return Object.assign(base, { addEventListener() {}, removeEventListener() {} }) as VNodeMock
    },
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

  const openLayer = vi.fn()
  const KeyboardProbe = defineComponent({
    setup() {
      useEditorKeyboard({ active: () => true, shortcuts: [{ id: 'open-layer', keys: 'Enter', run: openLayer }] })
      return () => h(ElementsPanel, { canvasReady: true, onClose })
    },
  })
  const Host = defineComponent({
    setup() {
      provideEditor(editor)
      return () => h(withKeyboard ? KeyboardProbe : ElementsPanel, withKeyboard ? {} : { canvasReady: true, onClose })
    },
  })
  const app = renderer.createApp(Host)
  app.mount(root)

  const section = (title: string) => findAll(root, (node) => node.tag === 'section' && node['aria-label'] === title)[0]!
  const button = (label: string, within: VNodeMock = root) =>
    findAll(within, (node) => node.tag === 'button' && (node['aria-label'] === label || textOf(node).trim() === label))[0]!
  const dispatchCanvas = (type: string, event: Record<string, unknown>) => {
    for (const fn of canvasListeners.get(type) ?? []) fn(event as unknown as Event)
  }
  const pressEnter = (target: VNodeMock) => {
    const path: VNodeMock[] = []
    for (let cur: VNodeMock | undefined = target; cur; cur = cur.parent as VNodeMock | undefined) path.push(cur)
    let defaultPrevented = false
    let stopped = false
    const event = {
      key: 'Enter', code: 'Enter', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false,
      target, composedPath: () => path,
      get defaultPrevented() { return defaultPrevented },
      preventDefault() { defaultPrevented = true },
      stopPropagation() { stopped = true },
    }
    for (const fn of windowListeners.get('keydown') ?? []) fn(event as unknown as Event)
    for (const node of path) {
      if (stopped) break
      if (typeof node.onKeydown === 'function') (node.onKeydown as (e: unknown) => void)(event)
    }
    if (!defaultPrevented && target instanceof FakeButton && target.type === 'button' && !target.disabled && target.tabindex !== '-1') {
      ;(target.onClick as (e: { detail: number }) => void)({ detail: 0 })
    }
    return { defaultPrevented }
  }
  return { app, editor, page, root, section, button, dispatchCanvas, pressEnter, openLayer, onClose }
}

describe('ElementsPanel click, keyboard, search and drag', () => {
  test('click, Enter and drag insert shapes, icons and frames undoably with bundled search previews', async () => {
    const { app, editor, page, root, section, button, dispatchCanvas, pressEnter, openLayer, onClose } = mountPanel({ left: 100, top: 50 }, true)
    try {
      await vi.waitFor(() => expect(button('Heart', section('Icons'))).toBeDefined(), { timeout: 10_000 })

      // Search input has a visible <label> that stays present while typing.
      const searchLabel = findAll(root, (node) => node.tag === 'label' && textOf(node).includes('Search elements'))[0]
      expect(searchLabel).toBeDefined()
      expect(findAll(searchLabel!, (node) => node.tag === 'input' && node.type === 'search')).toHaveLength(1)

      // Click inserts shape centred in the viewport.
      ;(button('Rectangle', section('Shapes')).onClick as (e: { detail: number }) => void)({ detail: 1 })
      expect(editor.getSelectedNode()).toMatchObject({ type: 'RECTANGLE', x: 320, y: 240 })
      editor.undoAction()
      expect(editor.graph.getChildren(page.id)).toHaveLength(0)

      // Editor keyboard intercepts Enter on non-button targets, but lets focused native tile buttons activate.
      expect(pressEnter({ tag: 'div', children: [] }).defaultPrevented).toBe(true)
      expect(openLayer).toHaveBeenCalledOnce()
      openLayer.mockClear()
      expect(pressEnter(button('Phone', section('Frames'))).defaultPrevented).toBe(false)
      expect(openLayer).not.toHaveBeenCalled()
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

  test('malformed or invalid external drag payloads are ignored without throwing or showing an unretryable error', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { app, editor, page, root, section, button, dispatchCanvas } = mountPanel()
    try {
      await vi.waitFor(() => expect(button('Heart', section('Icons'))).toBeDefined(), { timeout: 10_000 })
      const payloads = [
        '{not json',
        JSON.stringify({ kind: 'shape', id: 'unknown' }),
        JSON.stringify({ kind: 'evil', id: 'x' }),
        JSON.stringify({ kind: 'icon', id: 'not-a-lucide-id' }),
        JSON.stringify({ kind: 'icon', id: 'lucide:not-a-real-icon' }),
        JSON.stringify({ kind: 'icon', id: 'lucide:constructor' }),
      ]
      expect(await isKnownIcon(editor, 'lucide:constructor')).toBe(false)
      for (const raw of payloads) {
        const preventDefault = vi.fn()
        const stopPropagation = vi.fn()
        expect(() => dispatchCanvas('drop', {
          dataTransfer: { types: ['application/x-hubnx-element'], getData: () => raw },
          clientX: 250, clientY: 200, preventDefault, stopPropagation,
        })).not.toThrow()
        expect(preventDefault).not.toHaveBeenCalled()
      }
      await nextTick()
      expect(page.childIds).toHaveLength(0)
      expect(findAll(root, (node) => node.role === 'alert')).toHaveLength(0)
      expect(consoleError).not.toHaveBeenCalled()

      // A valid external icon payload still inserts normally.
      const preventDefault = vi.fn()
      dispatchCanvas('drop', {
        dataTransfer: { types: ['application/x-hubnx-element'], getData: () => JSON.stringify({ kind: 'icon', id: 'lucide:heart' }) },
        clientX: 250, clientY: 200, preventDefault, stopPropagation: vi.fn(),
      })
      expect(preventDefault).toHaveBeenCalledOnce()
      await vi.waitFor(() => expect(page.childIds).toHaveLength(1), { timeout: 10_000 })
    } finally {
      app.unmount()
    }
  })

  test('icon search and preview failures clear stale or blank tiles and offer Retry', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { app, editor, root, section, button } = mountPanel()
    try {
      await vi.waitFor(() => expect(button('Heart', section('Icons'))).toBeDefined(), { timeout: 10_000 })

      // Preview failure clears blank icon tiles and shows an alert with Retry that recovers.
      const previewsSpy = vi.spyOn(editor.iconProvider, 'previews').mockRejectedValueOnce(new Error('preview failed'))
      const searchInput = findAll(root, (node) => node.tag === 'input' && node.type === 'search')[0]!
      ;(searchInput.onInput as (event: { target: { value: string } }) => void)({ target: { value: 'arrow' } })
      await vi.waitFor(() => {
        expect(section('Icons')).toBeUndefined()
        const alert = findAll(root, (node) => node.role === 'alert')[0]
        expect(alert).toBeDefined()
        expect(textOf(alert)).toContain('Couldn’t load icons.')
      }, { timeout: 10_000 })

      previewsSpy.mockRestore()
      ;(button('Retry', findAll(root, (node) => node.role === 'alert')[0]!).onClick as () => void)()
      await vi.waitFor(() => {
        expect(findAll(root, (node) => node.role === 'alert')).toHaveLength(0)
        expect(findAll(section('Icons'), (node) => node.tag === 'button').length).toBeGreaterThan(0)
      }, { timeout: 10_000 })

      // Search failure clears stale icon tiles and shows Retry.
      const searchSpy = vi.spyOn(editor.iconProvider, 'search').mockRejectedValueOnce(new Error('search failed'))
      ;(searchInput.onInput as (event: { target: { value: string } }) => void)({ target: { value: 'star' } })
      await vi.waitFor(() => {
        expect(section('Icons')).toBeUndefined()
        expect(textOf(findAll(root, (node) => node.role === 'alert')[0])).toContain('Couldn’t load icons.')
      }, { timeout: 10_000 })
      searchSpy.mockRestore()
      expect(consoleError).toHaveBeenCalled()
    } finally {
      app.unmount()
    }
  })
})
