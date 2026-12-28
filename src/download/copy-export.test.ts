import { setImmediate } from 'node:timers/promises'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import { enableTyping } from '../../tests/helpers/enable-typing.ts'
import * as engine from '../engine/index.ts'
import { copyExport } from './copy-export.ts'

type Result = Awaited<ReturnType<typeof engine.exportDesign>>
const png = { format: 'png', scope: 'selection' } as const

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function setup() {
  const { editor, graph, page } = engine.createDesignEditor()
  onTestFinished(() => editor.dispose())
  const layer = graph.createNode('FRAME', page.id, {
    width: 40, height: 20,
    fills: [{ type: 'SOLID', visible: true, opacity: 1, color: { r: 1, g: 0, b: 0, a: 1 } }],
  })
  editor.select([layer.id])
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  class Item {
    constructor(readonly parts: Record<string, Promise<Blob>>) {}
  }
  const write = vi.fn(async (_items: Item[]) => {})
  vi.stubGlobal('ClipboardItem', Item)
  vi.stubGlobal('navigator', { clipboard: { write } })
  const exportDesign = vi.spyOn(engine, 'exportDesign')
  return { editor, graph, page, layer, log, write, exportDesign }
}

test.each([
  { format: 'png', type: 'image/png', data: new Uint8Array([0, 137, 80, 78, 71, 255]) },
  { format: 'svg', type: 'text/plain', data: '<svg>\n  <text>Été &amp; ☀</text>\n</svg>' },
] as const)('a $format press submits a promised $type before the export finishes', async ({ format, type, data }) => {
  const { editor, write, exportDesign } = setup()
  const file = Promise.withResolvers<Result>()
  exportDesign.mockReturnValueOnce(file.promise)
  const copying = copyExport(editor, { ...png, format })
  expect(write).toHaveBeenCalledOnce()
  const [item] = write.mock.calls[0][0]
  expect(Object.keys(item.parts)).toEqual([type])
  const part = item.parts[type]
  expect(part).toBeInstanceOf(Promise)
  file.resolve({ data, mimeType: format === 'svg' ? 'image/svg+xml' : type, extension: format, warnings: ['Effect omitted'] })
  const blob = await part
  expect(blob.type).toBe(type)
  expect(typeof data === 'string' ? await blob.text() : new Uint8Array(await blob.arrayBuffer())).toEqual(data)
  expect(await copying).toEqual({ error: '', warnings: ['Effect omitted'] })
  expect(exportDesign).toHaveBeenCalledOnce()
})

test.each(['write throws', 'write rejects', 'constructor throws'])('%s before a late export failure', async failure => {
  const { editor, log, write, exportDesign } = setup()
  const file = Promise.withResolvers<Result>()
  exportDesign.mockReturnValueOnce(file.promise)
  const refused = new Error('private drawing')
  if (failure === 'write throws') write.mockImplementationOnce(() => { throw refused })
  if (failure === 'write rejects') write.mockRejectedValueOnce(refused)
  if (failure === 'constructor throws') vi.stubGlobal('ClipboardItem', class { constructor() { throw refused } })
  const copying = copyExport(editor, png)
  await setImmediate()
  expect.soft(log).not.toHaveBeenCalled()
  file.reject(refused) // The browser never consumed its promise. Vitest reports unhandled rejections.
  const result = await copying
  expect(result.error).toMatch(/clipboard.*Download/i)
  expect(result.error).not.toContain(refused.message)
  expect(log).toHaveBeenCalledExactlyOnceWith('design.copy_export.failed')
  expect(exportDesign).toHaveBeenCalledOnce()
})

test.each(['write', 'ClipboardItem'])('missing %s leaves Download available without exporting', async api => {
  const { editor, exportDesign, log } = setup()
  if (api === 'write') vi.stubGlobal('navigator', {})
  else vi.stubGlobal('ClipboardItem', undefined)
  expect((await copyExport(editor, png)).error).toMatch(/unavailable.*Download/i)
  expect(log).toHaveBeenCalledWith('design.copy_export.failed')
  expect(exportDesign).not.toHaveBeenCalled()
})

test('export failure rejects the promised blob even when write resolves', async () => {
  const { editor, exportDesign, write, log } = setup()
  exportDesign.mockRejectedValueOnce(new Error('private drawing'))
  const { error } = await copyExport(editor, png)
  expect(error).toMatch(/export.*try again/i)
  expect(error).not.toContain('private drawing')
  await expect(write.mock.calls[0][0][0].parts['image/png']).rejects.toThrow()
  expect(log).toHaveBeenCalledExactlyOnceWith('design.copy_export.failed')
})

test.each(['cleared', 'deleted'])('a selection %s before the press prevents both export and write', async change => {
  const { editor, exportDesign, write } = setup()
  expect(editor.state.selectedIds.size).toBe(1)
  if (change === 'cleared') editor.select([])
  else editor.graph.deleteNode(editor.getSelectedNode()!.id)
  expect((await copyExport(editor, png)).error).toMatch(/select/i)
  expect(exportDesign).not.toHaveBeenCalled()
  expect(write).not.toHaveBeenCalled()
})

test.each(['cleared', 'replaced'])('a selection %s while fonts load never copies the page or a different layer', async change => {
  const { editor, graph, page, layer, write } = setup()
  const other = graph.createNode('RECTANGLE', page.id, { width: 10, height: 10, fills: layer.fills })
  const whole = await engine.exportDesign(editor, { scope: 'page', format: 'svg' })
  expect(whole.data).toContain('#FF0000')
  const copying = copyExport(editor, { ...png, format: 'svg' })
  expect(write).toHaveBeenCalledOnce()
  editor.select(change === 'cleared' ? [] : [other.id])
  expect((await copying).error).toMatch(/selection changed/i)
  await expect(write.mock.calls[0][0][0].parts['text/plain']).rejects.toThrow()
})

test('a missing picture names its layer only in the dialog, even when write rejects with the blob', async () => {
  const { editor, log, graph, layer, write } = setup()
  write.mockImplementationOnce(async ([item]) => { await item.parts['image/png'] })
  graph.updateNode(layer.id, {
    name: 'Private layer', fills: [{ ...layer.fills[0], type: 'IMAGE', imageHash: 'lost' }],
  })
  expect((await copyExport(editor, png)).error).toContain('The picture on “Private layer” is missing. Replace it and try again.')
  await expect(write.mock.calls[0][0][0].parts['image/png']).rejects.not.toThrow(/Private layer/)
  expect(log.mock.calls).toEqual([['design.export.failed', 'png'], ['design.copy_export.failed']])
})

test('an oversized PNG explains how to reduce its pixel count', async () => {
  const { editor, graph, layer } = setup()
  graph.updateNode(layer.id, { width: 5000, height: 5000 })
  expect((await copyExport(editor, { ...png, scale: 2 })).error).toMatch(/lower scale or a smaller selection/i)
})

test.each([
  { source: 'component', refused: true },
  { source: 'variable', refused: true },
  { source: 'instance', refused: false },
])('copying $source text keeps typing in one Undo step (refused: $refused)', async ({ source, refused }) => {
  const { editor, graph, page, layer, write } = setup()
  enableTyping(editor)
  const parent = source === 'variable' ? page : graph.createNode('COMPONENT', page.id)
  const original = graph.createNode('TEXT', parent.id, { text: 'Before', width: 180, height: 30, fills: layer.fills })
  const text = source === 'instance' ? graph.getChildren(graph.createInstance(parent.id, page.id)!.id)[0]! : original
  if (source === 'variable') {
    const word = graph.createVariable('Word', 'STRING', graph.createCollection('Brand').id, 'Before')
    editor.bindVariable(text.id, 'text', word.id)
    editor.undo.clear()
  }
  editor.select([text.id])
  const before = await engine.exportDesign(editor, png)
  editor.startTextEditing(text.id)
  editor.textEditor!.selectAll()
  function type(words: string) {
    editor.textEditor!.insert(words, text)
    editor.updateTextEditNode(text.id, { text: editor.textEditor!.state!.text })
  }
  type('After')
  expect(editor.undo.canUndo).toBe(false)
  if (refused) write.mockRejectedValueOnce(new Error('refused'))
  const { error } = await copyExport(editor, png)
  if (refused) expect(error).toMatch(/clipboard/i)
  else expect(error).toBe('')
  const blob = await write.mock.calls[0][0][0].parts['image/png']
  expect(new Uint8Array(await blob.arrayBuffer())).not.toEqual(before.data)
  expect(editor.state.editingTextId).toBe(text.id)
  expect.soft(editor.undo.canUndo).toBe(false)
  type(' all')
  editor.commitTextEdit()
  expect(text.text).toBe('After all')
  editor.undoAction()
  expect(text.text).toBe('Before')
})
