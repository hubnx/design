// @vitest-environment vue-client
import { nextTick, reactive } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { click, findAll, mountComponent, textContent as content } from '../../tests/helpers/mount-component.ts'
import { createDesignEditor, type SceneGraph } from '../engine/index.ts'
import { measureDocumentMemory, measureLayerMemory } from '../engine/memory-budget.ts'
import MemoryMeter from './MemoryMeter.vue'

const measure = vi.hoisted(() => vi.fn())
const editor = { state: reactive({ sceneVersion: 0, currentPageId: '' }), graph: {} as SceneGraph, onEditorEvent: vi.fn() }
vi.mock('../engine/index.ts', async importOriginal => ({
  ...await importOriginal<typeof import('../engine/index.ts')>(), useEditor: () => editor, measureDocumentMemory: measure,
}))
vi.mock('../engine/memory-budget.ts', { spy: true })

type Node = ReturnType<typeof mountComponent>['root']

function tags(node: Node): string[] {
  return [node.tag ?? '', ...node.children.flatMap(tags)]
}

function mountMeter() {
  let replaceGraph!: () => void
  const unsubscribe = vi.fn()
  editor.onEditorEvent.mockImplementation((event, listener) => {
    expect(event).toBe('graph:replaced')
    replaceGraph = listener
    return unsubscribe
  })
  const { editor: design, graph, page } = createDesignEditor()
  editor.graph = graph
  editor.state.currentPageId = page.id
  const { root, app } = mountComponent(MemoryMeter)
  const canvas = { focus: vi.fn() }
  vi.stubGlobal('document', { querySelector: (selector: string) => selector === '.canvas-stage canvas' ? canvas : null })
  const button = (name: string) => findAll(root, node => node.tag === 'button' && content(node) === name)[0]!
  function dialogElement() {
    const dialog = root.children.find(node => node.tag === 'dialog')!
    dialog.showModal = vi.fn(dialog.showModal as () => void)
    dialog.close = vi.fn(() => {
      dialog.open = false
      ;(dialog.onClose as () => void)()
    })
    return dialog
  }
  async function open() {
    const dialog = dialogElement()
    await click(button('Manage memory'))
    await nextTick()
    expect(dialog.open).toBe(true)
    return dialog
  }
  onTestFinished(() => {
    app.unmount()
    design.dispose()
    expect(unsubscribe).toHaveBeenCalledOnce()
    measure.mockReset()
    vi.mocked(measureLayerMemory).mockClear()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  return { root, replaceGraph, graph, page, button, dialogElement, open, canvas }
}

test('skips mount, measures on replacement, and waits a full quiet second after the last edit', async () => {
  vi.useFakeTimers()
  measure.mockReturnValue({ level: 'ok', ratio: 0.2 })
  const { root, replaceGraph } = mountMeter()
  await vi.advanceTimersByTimeAsync(1000)
  expect(measure).not.toHaveBeenCalled()
  replaceGraph()
  editor.state.sceneVersion++
  await nextTick()
  expect(measure).toHaveBeenCalledWith(editor.graph)
  expect(content(root)).toBe('')
  await vi.advanceTimersByTimeAsync(1000)
  expect(measure).toHaveBeenCalledOnce()
  editor.state.sceneVersion++
  await vi.advanceTimersByTimeAsync(800)
  editor.state.sceneVersion++
  await vi.advanceTimersByTimeAsync(999)
  expect(measure).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(1)
  expect(measure).toHaveBeenCalledTimes(2)
})

test.each([['warn', 0.72, 72], ['high', 0.999, 99]] as const)('shows a triangle and percentage at %s', async (level, ratio, percent) => {
  const { root, replaceGraph } = mountMeter()
  measure.mockReturnValue({ level, ratio, nodeCount: 20, imageCount: 0, largestImages: [] })
  replaceGraph()
  await nextTick()
  const strip = root.children.find(node => node.role === 'status')!
  expect(strip.class).toContain('warning')
  expect(content(strip)).toContain(`This design is using ${percent}% of what the browser can hold.`)
  expect(tags(strip)).toContain('svg')
  expect(tags(strip)).not.toContain('circle')
  expect(content(strip)).toContain('Manage memory')

  measure.mockReturnValue({ level: 'ok', ratio: 0.59 })
  replaceGraph()
  await nextTick()
  expect(content(root)).toBe('')
})

test('at the limit the Danger strip offers recovery and Manage memory opens the largest pictures by layer', async () => {
  const { root, replaceGraph, dialogElement } = mountMeter()
  const names = ['Cover', 'Background', 'Portrait', 'Sky', 'Logo']
  const largestImages = names.map((name, i) => ({ hash: String(i), name, bytes: (5 - i) * 1024 * 1024 }))
  measure.mockReturnValue({ level: 'full', ratio: 1, nodeCount: 34, imageCount: 9, largestImages })
  replaceGraph()
  await nextTick()
  const strip = root.children.find(node => node.role === 'alert')!
  expect(strip.class).not.toContain('warning')
  expect(tags(strip)).toContain('circle')
  expect(content(strip)).toContain("This design is at the browser's memory limit. Save as file, then remove or shrink the biggest pictures.")
  const manage = strip.children.find(node => content(node) === 'Manage memory')!
  const dialog = dialogElement()
  await click(manage)
  await nextTick()
  expect(dialog.showModal).toHaveBeenCalledOnce()
  expect(content(dialog)).toContain('100%')
  expect(content(dialog)).toContain('34 nodes · 9 pictures')
  const list = dialog.children.filter(node => node.tag === 'ol').at(-1)!
  expect(list.children.filter(node => node.tag === 'li').map(content)).toEqual(names.map((name, i) => name + (5 - i) + '.0 MB'))
  expect(findAll(dialog, node => node.tag === 'h3').map(content)).toEqual(['Largest layers and groups', 'Largest pictures'])
})

test('a real estimate identifies same-named layers by kind, page and parent before the pictures', async () => {
  const { graph, page, button, open, replaceGraph } = mountMeter()
  const frame = graph.createNode('FRAME', page.id, { name: 'Library' })
  const component = graph.createNode('COMPONENT', frame.id, { name: 'Badge' })
  graph.createNode('TEXT', component.id)
  const parent = graph.createNode('GROUP', graph.addPage('Back').id, { name: 'Labels' })
  graph.createNode('RECTANGLE', parent.id, { name: 'Badge', fills: [{
    type: 'IMAGE', imageHash: 'photo', visible: true, opacity: 1, color: { r: 0, g: 0, b: 0, a: 1 },
  }] })
  graph.images.set('photo', new Uint8Array(1024 * 1024))
  measure.mockImplementation(graph => measureDocumentMemory(graph, 1280 * 1024))
  replaceGraph()
  await nextTick()
  expect(button('Manage memory')['aria-haspopup']).toBe('dialog')
  const dialog = await open()
  expect(dialog.role).toBe('dialog')
  expect(content(findAll(dialog, node => node.id === dialog['aria-labelledby'])[0])).toBe('Manage memory')
  expect(button('Close')).toBeDefined()
  expect(content(dialog)).toContain('Estimates include children on loaded pages. Groups overlap and pictures can be shared. Don’t add these numbers together.')
  const lists = findAll(dialog, node => node.tag === 'ol')
  expect(lists).toHaveLength(2)
  const rows = findAll(lists[0]!, node => node.tag === 'li').map(content)
  expect(rows).toHaveLength(5)
  expect(rows[1]).toMatch(/Badge.*Rectangle.*Back.*Labels.*1 layer.*1\.0 MB/)
  expect(rows[3]).toMatch(/Badge.*Component.*Page 1.*Library.*2 layers.*<0\.1 MB/)
  expect(content(lists[1])).toBe('Badge1.0 MB')
})

test('only ranks while open, hides stale rows through a burst and clears them on dismissal and recovery', async () => {
  vi.useFakeTimers()
  const { root, graph, page, button, open, canvas, replaceGraph } = mountMeter()
  const layer = graph.createNode('TEXT', page.id, { name: 'First' })
  measure.mockImplementation(graph => measureDocumentMemory(graph, 4096))
  await vi.advanceTimersByTimeAsync(1000)
  expect(measureLayerMemory).not.toHaveBeenCalled()
  replaceGraph()
  await nextTick()
  editor.state.sceneVersion++
  await vi.advanceTimersByTimeAsync(1000)
  expect(measureLayerMemory).not.toHaveBeenCalled()
  const manage = button('Manage memory')
  manage.focus = vi.fn()
  const dialog = await open()
  expect(measureLayerMemory).toHaveBeenCalledOnce()
  expect(content(dialog)).toContain('First')
  expect(content(dialog)).toContain('0 pictures')
  graph.updateNode(layer.id, { name: 'Second' })
  editor.state.sceneVersion++
  await vi.advanceTimersByTimeAsync(800)
  expect(content(dialog)).toContain('Updating estimates…')
  expect(content(dialog)).not.toContain('First')
  graph.updateNode(layer.id, { name: 'Third' })
  editor.state.sceneVersion++
  await vi.advanceTimersByTimeAsync(999)
  expect(measureLayerMemory).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(1)
  expect(measureLayerMemory).toHaveBeenCalledTimes(2)
  expect(content(dialog)).toContain('Third')
  expect(content(dialog)).not.toContain('Updating estimates…')
  await click(button('Close'))
  await nextTick()
  expect(manage.focus).toHaveBeenCalled()
  expect(content(dialog)).not.toContain('Third')
  editor.state.sceneVersion++
  await vi.advanceTimersByTimeAsync(1000)
  expect(measureLayerMemory).toHaveBeenCalledTimes(2)
  await open()
  expect(content(dialog)).toContain('Third')
  graph.deleteNode(layer.id)
  editor.state.sceneVersion++
  await vi.advanceTimersByTimeAsync(1000)
  expect(content(root)).toBe('')
  expect(measureLayerMemory).toHaveBeenCalledTimes(3)
  expect(canvas.focus).toHaveBeenCalledOnce()
})

test('replacement cancels the quiet refresh, drops all old names and shows the empty state without photos', async () => {
  vi.useFakeTimers()
  const { graph, page, open, replaceGraph } = mountMeter()
  graph.createNode('FRAME', page.id, { name: 'Previous file' })
  measure.mockImplementation(graph => measureDocumentMemory(graph, 2048))
  replaceGraph()
  await nextTick()
  const dialog = await open()
  expect(content(dialog)).toContain('Previous file')
  editor.state.sceneVersion++
  await vi.advanceTimersByTimeAsync(500)
  const next = createDesignEditor()
  onTestFinished(() => next.editor.dispose())
  editor.graph = next.graph
  replaceGraph()
  await vi.advanceTimersByTimeAsync(0)
  expect(content(dialog)).toContain('Largest layers and groups')
  expect(content(dialog)).toContain('No layers on loaded pages.')
  expect(content(dialog)).not.toContain('Previous file')
  await vi.advanceTimersByTimeAsync(1000)
  expect(measureLayerMemory).toHaveBeenCalledTimes(2)
})

test('a failed ranking leaves pictures and recovery available, logs only an event and retries the live graph', async () => {
  const { graph, page, button, open, replaceGraph } = mountMeter()
  graph.createNode('FRAME', page.id, { name: 'Private frame' })
  measure.mockReturnValue({ level: 'warn', ratio: 0.7, nodeCount: 3, imageCount: 1,
    largestImages: [{ hash: 'a', name: 'Photo', bytes: 1048576 }] })
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(measureLayerMemory).mockRejectedValueOnce(new Error('Private frame'))
  replaceGraph()
  await nextTick()
  const dialog = await open()
  const error = findAll(dialog, node => node.role === 'alert')[0]!
  expect(content(error)).toContain('Couldn’t estimate layers. Try again.')
  expect(tags(error)).toContain('circle')
  expect(content(dialog)).toContain('Photo1.0 MB')
  expect(log.mock.calls).toEqual([['design.memory.layers_failed']])
  button('Close').focus = vi.fn()
  await click(button('Retry'))
  await nextTick()
  expect(content(dialog)).toContain('Private frame')
  expect(content(dialog)).not.toContain('Couldn’t estimate layers.')
  expect(button('Close').focus).toHaveBeenCalled()
})

test('a slow estimate can be cancelled and its late result cannot overwrite a reopened dialog', async () => {
  vi.useFakeTimers()
  const { graph, page, button, open, replaceGraph } = mountMeter()
  const layer = graph.createNode('TEXT', page.id, { name: 'Before' })
  measure.mockImplementation(graph => measureDocumentMemory(graph, 4096))
  const held = Promise.withResolvers<Awaited<ReturnType<typeof measureLayerMemory>>>()
  vi.mocked(measureLayerMemory).mockReturnValueOnce(held.promise)
  replaceGraph()
  await nextTick()
  const dialog = await open()
  const signal = vi.mocked(measureLayerMemory).mock.calls[0]![1]
  await vi.advanceTimersByTimeAsync(300)
  expect(button('Cancel')).toBeDefined()
  await vi.advanceTimersByTimeAsync(4700)
  expect(findAll(dialog, node => node.tag === 'progress')[0]?.['aria-label']).toBe('Estimating layers')
  await click(button('Cancel'))
  expect(signal.aborted).toBe(true)
  expect(dialog.open).toBe(false)
  graph.updateNode(layer.id, { name: 'After' })
  await open()
  expect(content(dialog)).toContain('After')
  held.resolve([])
  await vi.advanceTimersByTimeAsync(0)
  expect(content(dialog)).toContain('After')
})

test.each(['page', 'edit', 'file'])('a %s change invalidates a pending ranking before its queued failure runs', async change => {
  vi.useFakeTimers()
  const { graph, page, open, replaceGraph } = mountMeter()
  graph.createNode('FRAME', page.id, { name: 'Current' })
  const other = graph.addPage('Other')
  measure.mockImplementation(graph => measureDocumentMemory(graph, 4096))
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const held = Promise.withResolvers<Awaited<ReturnType<typeof measureLayerMemory>>>()
  vi.mocked(measureLayerMemory).mockReturnValueOnce(held.promise)
  replaceGraph()
  await nextTick()
  const dialog = await open()
  const signal = vi.mocked(measureLayerMemory).mock.calls[0]![1]
  expect(signal.aborted).toBe(false)
  expect(content(dialog)).toContain('Updating estimates…')
  // The rejection is already queued when the edit arrives, before Vue batches its watchers.
  held.reject(new Error('Superseded'))
  if (change === 'page') editor.state.currentPageId = other.id
  if (change === 'edit') editor.state.sceneVersion++
  if (change === 'file') replaceGraph()
  expect(signal.aborted).toBe(true)
  await vi.advanceTimersByTimeAsync(1000)
  expect(measureLayerMemory).toHaveBeenCalledTimes(2)
  expect(content(dialog)).toContain('Current')
  expect(log.mock.calls).toEqual([])
})
