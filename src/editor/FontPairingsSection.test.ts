// @vitest-environment vue-client
import { h, nextTick } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { click, findAll, mountComponent, textContent } from '../../tests/helpers/mount-component.ts'
import * as engine from '../engine/font-pairings.ts'
import { createDesignEditor, provideEditor } from '../engine/index.ts'
import FontPairingsSection from './FontPairingsSection.vue'

function mount() {
  const { editor, graph, page } = createDesignEditor()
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
  expect(families()).toHaveLength(10)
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
  click(button('Apply Modern launch to frame'))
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
  click(button('Poppins'))
  expect(text.fontFamily).toBe('Poppins')
  expect(text.styleRuns[0]?.style.fontFamily).not.toBe('Lora')
  expect(text.styleRuns[0]?.style.fontWeight).toBe(700)
  editor.undoAction()
  expect(graph.getNode(text.id)).toMatchObject({ fontFamily: 'Inter', styleRuns })
})
