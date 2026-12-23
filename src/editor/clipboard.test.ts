// Rule: layers copy, cut and paste within a design and between designs; pictures, SVG and words from elsewhere land on top of
// the design in one Undo step; a dropped file never makes the browser leave the design; fields keep the browser's own keys.
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { readyToCopy } from '../engine/clipboard.ts'
import { createDesignEditor, type SceneNode } from '../engine/index.ts'
import { useLocalFonts } from '../engine/node-fonts.ts'
import { installClipboard } from './clipboard.ts'

useLocalFonts()
beforeAll(readyToCopy)
const closes: (() => void)[] = []
afterEach(() => {
  for (const close of closes.splice(0)) close()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
const picture = new File([png], 'Cover.png', { type: 'image/png' })
const badge = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#ff0000"/></svg>'
const flow = { layoutMode: 'VERTICAL', primaryAxisSizing: 'FIXED', counterAxisSizing: 'FIXED' } as const

/** What the system's clipboard holds, as a browser passes it from page to page. */
function clipboard(files: File[] = [], held: Record<string, string> = {}) {
  return { files, types: files.length ? ['Files'] : [], held, dropEffect: 'none',
    setData(type: string, value: string) { held[type] = value }, getData: (type: string) => held[type] ?? '' }
}
type Clipboard = ReturnType<typeof clipboard>

function open({ writes = true } = {}) {
  const page = new EventTarget()
  const whole: Record<string, string> = {}
  const write = vi.fn(async ([item]: { parts: Record<string, Promise<Blob>> }[]) => {
    if (!writes) throw new Error('refused')
    for (const [type, part] of Object.entries(item!.parts)) whole[type] = await (await part).text()
  })
  vi.stubGlobal('window', page)
  vi.stubGlobal('navigator', { clipboard: { write } })
  vi.stubGlobal('ClipboardItem', class { parts: object; constructor(parts: object) { this.parts = parts } })
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 100, height: 50, close() {} })))
  const design = createDesignEditor()
  const { editor, graph } = design
  editor.setViewportSize(800, 600)
  const frame = graph.createNode('FRAME', design.page.id, { width: 800, height: 600, ...flow })
  const words = graph.createNode('TEXT', frame.id, { name: 'Words', text: 'Bake sale', width: 300, height: 40 })
  const canvas = { closest: () => null }
  const stage = { contains: (target: unknown) => target === canvas, querySelector: () => null, getBoundingClientRect: () => ({ left: 0, top: 0 }) }
  const options = { enabled: () => true, openDesign: vi.fn(), tell: vi.fn() }
  const stop = installClipboard(editor, stage as unknown as Element, options)
  closes.push(() => { stop(); editor.dispose() })
  function fire(type: string, data: Clipboard, more: object = {}) {
    const event = Object.assign(new Event(type, { cancelable: true }), { clipboardData: data, dataTransfer: data })
    for (const [key, value] of Object.entries({ target: canvas, ...more })) Object.defineProperty(event, key, { value })
    page.dispatchEvent(event)
    return event
  }
  const steps = () => editor.undo.stacks.undo.map(step => step.label)
  return { ...design, frame, words, fire, whole, write, steps, ...options, tellLast: () => options.tell.mock.lastCall?.[0] }
}
const settled = (check: () => void) => vi.waitFor(check, { timeout: 10_000 })
const names = (nodes: SceneNode[]) => nodes.map(({ name }) => name)

test('a copied layer pastes beside itself at once, also where the browser refuses the full copy', async () => {
  const { editor, graph, frame, words, fire, steps, tellLast } = open({ writes: false })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  editor.select([words.id])
  const data = clipboard()
  expect(fire('copy', data).defaultPrevented).toBe(true)
  expect(data.held['text/plain']).toBe('Bake sale')
  expect(fire('paste', data).defaultPrevented).toBe(true)
  await settled(() => expect(names(graph.getChildren(frame.id))).toEqual(['Words', 'Words']))
  expect(editor.getSelectedNode()).toMatchObject({ text: 'Bake sale', parentId: frame.id })
  expect(steps()).toEqual(['Paste'])
  expect(tellLast()).toBe('')
})

test('where the browser refuses the full copy, a cut says that only this tab has the layers', async () => {
  const { editor, words, fire, tellLast } = open({ writes: false })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  editor.select([words.id])
  fire('cut', clipboard())
  await settled(() => expect(tellLast()).toBe('Your browser let only this tab keep what you cut. Paste it here, or bring it back with Undo.'))
  editor.undoAction()
  expect(editor.graph.getNode(words.id)).toBeDefined()
})

test('a nudge right before a cut, or between a copy and its paste, is a step of its own before it', async () => {
  const { editor, graph, frame, fire, steps } = open()
  const badge = graph.createNode('RECTANGLE', frame.id, { x: 50, y: 60, layoutPositioning: 'ABSOLUTE' })
  editor.select([badge.id])
  const data = clipboard()
  fire('copy', data)
  editor.nudgeSelected(5, 0)
  fire('paste', data)
  await settled(() => expect(steps()).toHaveLength(2))
  editor.undoAction()
  expect([frame.childIds.length, graph.getNode(badge.id)!.x]).toEqual([2, 55])
  editor.select([badge.id])
  editor.nudgeSelected(5, 0)
  fire('cut', clipboard())
  expect(steps()).toHaveLength(3)
  editor.undoAction()
  expect(graph.getNode(badge.id)!.x).toBe(60)
})

test('cut takes the layers off, leaves locked ones, and paste brings them back', async () => {
  const { editor, graph, frame, words, fire } = open()
  const locked = graph.createNode('RECTANGLE', frame.id, { name: 'Locked', locked: true })
  editor.select([words.id, locked.id])
  const data = clipboard()
  fire('cut', data)
  expect(names(graph.getChildren(frame.id))).toEqual(['Locked'])
  fire('paste', data)
  await settled(() => expect(names(graph.getChildren(frame.id))).toContain('Words'))
  editor.select([locked.id])
  expect(fire('cut', clipboard()).defaultPrevented).toBe(false)
  expect(graph.getNode(locked.id)).toBeDefined()
})

test('a copy pastes on top of another design, which is told which pictures stayed behind', async () => {
  const from = open()
  const photo = from.graph.createNode('RECTANGLE', from.frame.id, { name: 'Photo', width: 90, height: 60,
    fills: [{ type: 'IMAGE', imageHash: from.editor.storeImage(png), imageScaleMode: 'FILL', color: { r: 0, g: 0, b: 0, a: 0 }, opacity: 1, visible: true }] })
  from.editor.select([photo.id])
  from.fire('copy', clipboard())
  await settled(() => expect(from.whole['text/html']).toContain('(figma)'))
  const to = open()
  const layout = { ...to.words }
  to.fire('paste', clipboard([], from.whole))
  await settled(() => expect(to.tellLast()).toMatch(/picture didn’t come along/))
  expect(to.editor.getSelectedNode()).toMatchObject({ name: 'Photo', parentId: to.frame.id, layoutPositioning: 'ABSOLUTE', width: 90 })
  expect(to.words).toMatchObject({ x: layout.x, y: layout.y })
})

test.each([
  { what: 'words', data: () => clipboard([], { 'text/plain': 'Saturday 14 March' }), step: 'Paste text', layer: { type: 'TEXT', text: 'Saturday 14 March', fontSize: 33 } },
  { what: 'a long text', data: () => clipboard([], { 'text/plain': 'Everyone is welcome. '.repeat(20) }), step: 'Paste text', layer: { type: 'TEXT', width: 640 } },
  { what: 'words with a picture of them', data: () => clipboard([picture], { 'text/plain': 'Open late', 'text/html': '<style>p { color: red }</style><p>Open&nbsp;late</p>' }), step: 'Paste text', layer: { type: 'TEXT', text: 'Open late' } },
  { what: 'a page about Figma', data: () => clipboard([], { 'text/plain': 'Its mark is (figma)', 'text/html': '<p>Its mark is (figma)</p>' }), step: 'Paste text', layer: { type: 'TEXT', text: 'Its mark is (figma)' } },
  { what: 'an SVG', data: () => clipboard([], { 'text/plain': badge }), step: 'Paste SVG', layer: { type: 'FRAME', width: 40, height: 40, fills: [] } },
  { what: 'an SVG larger than the design', data: () => clipboard([], { 'text/plain': badge.replace(/="40"/g, '="1200"') }), step: 'Paste SVG', layer: { width: 600, height: 600 } },
  { what: 'a picture', data: () => clipboard([picture], { 'text/plain': 'Cover.png' }), step: 'Add Cover.png', layer: { type: 'RECTANGLE', name: 'Cover', width: 100, height: 50 } },
  { what: 'a picture copied from a web page', data: () => clipboard([picture], { 'text/plain': 'https://example.org/cover.png', 'text/html': '<meta charset="utf-8"><img src="https://example.org/cover.png" alt="Cover">' }),
    step: 'Add Cover.png', layer: { type: 'RECTANGLE', width: 100, height: 50 } },
  { what: 'a picture that comes with its address alone', data: () => clipboard([picture], { 'text/plain': 'https://example.org/cover.png' }), step: 'Add Cover.png', layer: { type: 'RECTANGLE' } },
])('$what from elsewhere lands in the middle on top of the design, as one step that moves nothing else', async ({ data, step, layer }) => {
  const { editor, graph, frame, words, fire, steps } = open()
  const { x, y } = words
  fire('paste', data())
  await settled(() => expect(steps()).toEqual([step]))
  const added = editor.getSelectedNode()!
  expect(added).toMatchObject({ parentId: frame.id, layoutPositioning: 'ABSOLUTE', ...layer })
  expect(Math.abs(added.x + added.width / 2 - 400)).toBeLessThan(2)
  expect(Math.abs(added.y + added.height / 2 - 300)).toBeLessThan(2)
  expect(words).toMatchObject({ x, y })
  editor.undoAction()
  expect(names(graph.getChildren(frame.id))).toEqual(['Words'])
  expect(graph.getChildren(editor.state.currentPageId)).toHaveLength(1)
  editor.redoAction()
  expect(graph.getChildren(frame.id)).toHaveLength(2)
})

/** The layers of a copy made in another design, as they go to one that never saw them. */
async function copied() {
  const from = open()
  from.editor.select([from.words.id])
  from.fire('copy', clipboard())
  await settled(() => expect(from.whole['text/html']).toContain('(figma)'))
  return from.whole
}

test('what is pasted twice at once lands on top of the design each time, above a first layer that is drawn on top', async () => {
  const layers = await copied()
  const { editor, graph, frame, fire, steps } = open()
  graph.updateNode(frame.id, { itemReverseZIndex: true })
  const drawing = () => clipboard([new File([badge], 'Badge.svg', { type: 'image/svg+xml' })])
  for (const what of [drawing, drawing, () => clipboard([], layers), () => clipboard([], layers), () => clipboard([], { 'text/plain': 'Open late' })]) {
    fire('paste', what())
  }
  await settled(() => expect(steps()).toHaveLength(5))
  const added = graph.getChildren(frame.id).slice(0, -1)
  expect(names(added).sort()).toEqual(['Badge', 'Badge', 'Open late', 'Words', 'Words'])
  expect(added.every(({ layoutPositioning }) => layoutPositioning === 'ABSOLUTE')).toBe(true)
  expect(graph.getChildren(editor.state.currentPageId)).toHaveLength(1)
  for (let step = 0; step < 5; step++) editor.undoAction()
  expect(graph.getChildren(frame.id)).toHaveLength(1)
})

test('a file still being read when another page is opened is let go', async () => {
  const { editor, graph, frame, fire, steps } = open()
  const read = Promise.withResolvers<string>()
  const slow = Object.assign(new File([badge], 'Badge.svg', { type: 'image/svg+xml' }), { text: () => read.promise })
  fire('drop', clipboard([slow]), { clientX: 200, clientY: 150 })
  const other = graph.createNode('CANVAS', graph.rootId, { name: 'Second' })
  await editor.switchPage(other.id)
  read.resolve(badge)
  await new Promise(resolve => setTimeout(resolve, 100))
  expect([other.childIds.length, frame.childIds.length, steps().length]).toEqual([0, 1, 0])
})

test('the frame a double-click entered keeps its layers where they are', async () => {
  const layers = await copied()
  const { editor, graph, frame, fire, steps } = open()
  const card = graph.createNode('FRAME', frame.id, { width: 300, height: 200, ...flow })
  const line = graph.createNode('RECTANGLE', card.id, { width: 300, height: 20 })
  for (const data of [clipboard([], layers), clipboard([], { 'text/plain': badge }), clipboard([], { 'text/plain': 'Open late' })]) {
    editor.select([line.id])
    editor.enterContainer(card.id)
    const before = steps().length
    fire('paste', data)
    await settled(() => expect(steps()).toHaveLength(before + 1))
    expect(editor.getSelectedNode()).toMatchObject({ parentId: frame.id, layoutPositioning: 'ABSOLUTE' })
  }
  expect(card.childIds).toEqual([line.id])
  expect(line).toMatchObject({ x: 0, y: 0 })
})

test('Undo after a paste that follows a nudge takes back the paste, then the nudge', async () => {
  const layers = await copied()
  for (const data of [clipboard([], layers), clipboard([], { 'text/plain': 'Open late' }), clipboard([picture])]) {
    const { editor, graph, frame, fire, steps } = open()
    const badge = graph.createNode('RECTANGLE', frame.id, { x: 50, y: 60, layoutPositioning: 'ABSOLUTE' })
    editor.select([badge.id])
    editor.nudgeSelected(5, 0)
    fire('paste', data)
    await settled(() => expect(steps()).toHaveLength(2))
    expect(editor.getSelectedNode()).toMatchObject({ parentId: frame.id, layoutPositioning: 'ABSOLUTE' })
    editor.undoAction()
    expect(frame.childIds).toHaveLength(2)
    expect(badge.x).toBe(55)
    editor.undoAction()
    expect(badge.x).toBe(50)
  }
})

test('files dropped together are one step, and the ones that can’t be added are named', async () => {
  const { editor, frame, fire, steps, tellLast } = open()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const other = (name: string) => new File(['x'], name)
  fire('drop', clipboard([picture, other('Notes.docx'), new File([badge], 'Badge.svg', { type: 'image/svg+xml' }), other('Empty.svg')]), { clientX: 200, clientY: 150 })
  await settled(() => expect(tellLast()).toBe('Couldn’t add “Notes.docx” and “Empty.svg”. Add a PNG, JPG, WebP or SVG file.'))
  expect(steps()).toEqual(['Add 2 files'])
  expect(names(editor.getSelectedNodes())).toEqual(['Cover', 'Badge'])
  editor.undoAction()
  expect(frame.childIds).toHaveLength(1)
})

test('a dropped picture lands where it was let go, a .fig opens, and no file makes the browser leave the design', async () => {
  const { editor, frame, fire, openDesign, tellLast } = open()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const at = { clientX: 200, clientY: 150 }
  const over = clipboard([picture])
  expect(fire('dragover', over, at).defaultPrevented).toBe(true)
  expect(over.dropEffect).toBe('copy')
  fire('drop', over, at)
  await settled(() => expect(editor.getSelectedNode()).toMatchObject({ parentId: frame.id, x: 150, y: 125 }))
  const fig = new File(['fig'], 'Menu.fig')
  fire('drop', clipboard([fig]), at)
  fire('drop', clipboard([picture, fig]), at)
  expect(tellLast()).toBe('Nothing was added or opened. Drop “Menu.fig” on its own to open it.')
  expect(openDesign).toHaveBeenCalledExactlyOnceWith(fig)
  fire('drop', clipboard([new File(['x'], 'Notes.docx')]), at)
  await settled(() => expect(tellLast()).toContain('Couldn’t add “Notes.docx”'))
  const beside = clipboard([picture])
  expect(fire('dragover', beside, { ...at, target: { closest: () => null } }).defaultPrevented).toBe(true)
  expect(beside.dropEffect).toBe('none')
  expect(fire('drop', beside, { ...at, target: { closest: () => null } }).defaultPrevented).toBe(true)
  const link = { ...clipboard(), types: ['text/uri-list'] }
  expect(fire('dragover', link, at).defaultPrevented).toBe(true)
  expect(link.dropEffect).toBe('none')
  expect(fire('dragover', link, { target: { closest: () => ({}) } }).defaultPrevented).toBe(false)
  expect(editor.undo.stacks.undo).toHaveLength(1)
})

test('fields, typing on the canvas and an empty selection keep the browser’s own copy and paste', () => {
  const { editor, words, fire } = open()
  expect(fire('copy', clipboard()).defaultPrevented).toBe(false)
  editor.select([words.id])
  const field = { target: { closest: () => ({}) } }
  for (const type of ['copy', 'cut', 'paste', 'beforepaste']) expect(fire(type, clipboard(), field).defaultPrevented).toBe(false)
  editor.state.editingTextId = words.id
  expect(fire('cut', clipboard()).defaultPrevented).toBe(false)
  editor.state.editingTextId = null
  expect(fire('beforecopy', clipboard()).defaultPrevented).toBe(true)
  expect(editor.graph.getNode(words.id)).toBeDefined()
})
