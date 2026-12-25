// @vitest-environment vue-client
import { h, nextTick } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { click, findAll, mountComponent, textContent } from '../../tests/helpers/mount-component.ts'
import * as engine from '../engine/font-pairings.ts'
import { keepFontsOnOurSite } from '../engine/fonts.ts'
import { useLocalFonts } from '../engine/node-fonts.ts'
import { createDesignEditor, provideEditor } from '../engine/index.ts'
import FontPairingsSection from './FontPairingsSection.vue'

function mount() {
  const { editor, graph, page } = createDesignEditor()
  useLocalFonts()
  editor.setViewportSize(800, 600)
  const { app, root } = mountComponent({
    setup() {
      provideEditor(editor)
      return () => h(FontPairingsSection, { canvasReady: true })
    },
  })
  onTestFinished(() => { app.unmount(); editor.dispose(); vi.restoreAllMocks() })
  const buttons = () => findAll(root, node => node.tag === 'button')
  const button = (name: string) => buttons().find(node => (node['aria-label'] ?? textContent(node).trim()) === name)!
  const families = () => buttons().filter(node => node.class === 'button-quiet family').map(textContent)
  return { editor, graph, page, root, button, families }
}

test('the chips and search narrow the list and In this file follows edits and undo', async () => {
  const { editor, root, button, families } = mount()
  expect(families()).toHaveLength(11)
  expect(families()).toContain('Noto Naskh Arabic')
  click(button('Popular'))
  await nextTick()
  expect(families()).toHaveLength(6)
  click(button('Variable'))
  await nextTick()
  expect(families()).toHaveLength(7)
  expect(families()).not.toContain('Poppins')
  click(button('In this file'))
  await nextTick()
  expect(families()).toEqual([])
  engine.insertFontPairing(editor, 'editorial')
  await nextTick()
  expect(families()).toEqual(['Lora', 'Playfair Display'])
  const search = findAll(root, node => node.tag === 'input')[0]!
  search.value = 'pLaY'
  ;(search.input as (event: { target: unknown }) => void)({ target: search })
  await nextTick()
  expect(families()).toEqual(['Playfair Display'])
  editor.undoAction()
  await nextTick()
  expect(families()).toEqual([])
})

test('each combination can be inserted and a selected frame can be restyled in place', async () => {
  const insert = vi.spyOn(engine, 'insertFontPairing')
  const { editor, graph, page, root, button } = mount()
  expect(findAll(root, node => String(node['aria-label']).startsWith('Add '))).toHaveLength(6)
  click(button('Add Editorial, Playfair Display and Lora'))
  expect(insert).toHaveBeenCalledWith(editor, 'editorial')
  await nextTick()
  const frame = editor.getSelectedNode()!
  expect(frame.type).toBe('FRAME')
  await click(button('Apply Modern launch to frame'))
  expect(graph.getChildren(page.id)).toHaveLength(1)
  expect(graph.getChildren(frame.id).map(node => node.fontFamily)).toEqual(['Space Grotesk', 'DM Sans'])
})

test('a family changes one unlocked text layer including mixed runs and leaves other styles undoable', async () => {
  const { editor, graph, page, button } = mount()
  expect(button('Poppins').disabled).toBe(true)
  const group = graph.createNode('GROUP', page.id, { locked: true })
  const styleRuns = [{ start: 0, length: 1, style: { fontFamily: 'Lora', fontWeight: 700 } }]
  const text = graph.createNode('TEXT', group.id, { text: 'Hi', styleRuns })
  editor.select([text.id])
  await nextTick()
  expect(button('Poppins').disabled).toBe(true)
  editor.updateNodeWithUndo(group.id, { locked: false })
  await nextTick()
  expect(button('Poppins').disabled).toBe(false)
  const changing = click(button('Poppins'))
  expect(text.fontFamily).toBe('Inter')
  await changing
  expect(text.fontFamily).toBe('Poppins')
  expect(text.styleRuns[0]?.style.fontFamily).not.toBe('Lora')
  expect(text.styleRuns[0]?.style.fontWeight).toBe(700)
  editor.undoAction()
  expect(graph.getNode(text.id)).toMatchObject({ fontFamily: 'Inter', styleRuns })
})

test('Apply to frame needs at least one unlocked text descendant', async () => {
  const { editor, graph, page, button } = mount()
  const frame = graph.createNode('FRAME', page.id)
  editor.select([frame.id])
  await nextTick()
  const apply = () => button('Apply Editorial to frame')
  expect(apply().disabled).toBe(true)
  const group = graph.createNode('GROUP', frame.id, { locked: true })
  graph.createNode('TEXT', group.id, { text: 'Words' })
  editor.requestRender()
  await nextTick()
  expect(apply().disabled).toBe(true)
  editor.updateNodeWithUndo(group.id, { locked: false })
  await nextTick()
  expect(apply().disabled).toBe(false)
})

test('only the latest family choice makes an edit', async () => {
  const { editor, graph, page, button } = mount()
  const text = graph.createNode('TEXT', page.id, { text: 'Hi' })
  editor.select([text.id])
  await nextTick()
  await Promise.all([click(button('Lora')), click(button('Caveat'))])
  expect(text.fontFamily).toBe('Caveat')
  editor.undoAction()
  expect(text.fontFamily).toBe('Inter')
  expect(editor.undo.canUndo).toBe(false)
})

test.each([
  ['Apply Bold poster to frame', 'Montserrat'],
  ['Titillium Web', 'Titillium Web'],
])('%s rebuilds imported lettering on its curve in the new face', async (choice, family) => {
  const { editor, graph, page, button } = mount()
  const frame = graph.createNode('FRAME', page.id)
  const text = graph.createNode('TEXT', frame.id, {
    text: 'Hi', fontSize: 24, fontWeight: 800, textAutoResize: 'NONE',
    textPathBox: { x: 0, y: 0, width: 200, height: 50 },
    textPathData: { normalizedSize: { x: 200, y: 50 }, tValue: 0, forward: true, network: {
      vertices: [{ x: 0, y: 50 }, { x: 200, y: 50 }], regions: [],
      segments: [{ start: 0, end: 1, tangentStart: { x: 50, y: -50 }, tangentEnd: { x: -50, y: -50 } }],
    } },
    derivedTextGlyphs: [{ x: 0, y: 50, fontSize: 24, commandsBlob: new Uint8Array() }],
  })
  editor.select([choice === family ? text.id : frame.id])
  await nextTick()
  await click(button(choice))
  expect(text.fontFamily).toBe(family)
  expect(text.derivedTextGlyphs).toHaveLength(2)
  expect(text.derivedTextGlyphs![0]!.commandsBlob.length).toBeGreaterThan(0)
  expect(text.derivedTextGlyphs![1]!.y).toBeLessThan(text.derivedTextGlyphs![0]!.y)
})

test('a failed font leaves the old family selected and the picker ready to retry', async () => {
  const { editor, graph, page, root, button } = mount()
  const text = graph.createNode('TEXT', page.id, { text: 'Words' })
  editor.select([text.id])
  await nextTick()
  keepFontsOnOurSite(async () => null)
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const pending = click(button('Bebas Neue'))
  await nextTick()
  expect(textContent(root)).toContain('Loading fonts…')
  await pending
  expect(textContent(root)).not.toContain('Loading fonts…')
  expect(findAll(root, node => node.role === 'alert')).toHaveLength(1)
  expect(log).toHaveBeenCalledWith('design.easy.font_edit_failed')
  expect(button('Inter')['aria-pressed']).toBe(true)
  expect(editor.undo.canUndo).toBe(false)
  useLocalFonts()
  await click(button('Bebas Neue'))
  expect(findAll(root, node => node.role === 'alert')).toHaveLength(0)
  expect(text.fontFamily).toBe('Bebas Neue')
})

test('selecting another layer cancels a pending frame edit', async () => {
  const { editor, graph, page, button } = mount()
  const frame = graph.createNode('FRAME', page.id)
  const text = graph.createNode('TEXT', frame.id, { text: 'Words' })
  editor.select([frame.id])
  await nextTick()
  const pending = click(button('Apply Editorial to frame'))
  editor.select([text.id])
  await pending
  expect(text.fontFamily).toBe('Inter')
  expect(editor.undo.canUndo).toBe(false)
})
