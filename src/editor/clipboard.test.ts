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
  { what: 'an SVG', data: () => clipboard([], { 'text/plain': badge }), step: 'Paste SVG', layer: { width: 40, height: 40 } },
  { what: 'a picture', data: () => clipboard([picture], { 'text/plain': 'Cover.png' }), step: 'Add picture Cover.png', layer: { type: 'RECTANGLE', name: 'Cover', width: 100, height: 50 } },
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
