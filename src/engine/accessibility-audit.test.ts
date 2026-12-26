import { readFileSync } from 'node:fs'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { stillFramePaint } from '@open-pencil/scene-graph/paints'
import { expect, onTestFinished, test } from 'vitest'
import { createLayerClipboard, readyToCopy } from './clipboard.ts'
import { auditDesign, createDesignEditor, DESIGN_PLUGIN_ID, getAltText, openFigBytes, serializeDocument, setAltText } from './index.ts'
import { layOutTemplate } from './lay-out-template.ts'
import { useLocalFonts } from './node-fonts.ts'

function solid(grey: number, opacity = 1, a = 1) {
  const channel = grey / 255
  return { type: 'SOLID' as const, color: { r: channel, g: channel, b: channel, a }, opacity, visible: true }
}
const image = { ...solid(0), type: 'IMAGE' as const }

test('descriptions and decorative marks round-trip in .fig and each edit undoes in one step', async () => {
  const { editor, graph, page } = createDesignEditor()
  const other = [{ pluginId: 'another', key: 'alt-text', value: 'Untouched' },
    { pluginId: DESIGN_PLUGIN_ID, key: 'reflow-flip', value: '1' }]
  const photo = graph.createNode('RECTANGLE', page.id, { name: 'Photo', fills: [image], pluginData: other })
  const border = graph.createNode('RECTANGLE', page.id, { name: 'Border', fills: [image] })
  const text = 'a'.repeat(250)
  setAltText(editor, photo.id, { text: '  ' + text + 'b  ' })
  setAltText(editor, border.id, { decorative: true })
  expect(getAltText(photo)).toEqual({ text, decorative: false })
  expect(getAltText(border)).toEqual({ text: '', decorative: true })
  expect(photo.pluginData).toEqual(expect.arrayContaining(other))
  expect(editor.undo.peekUndo()?.label).toBe('Update alt text')

  const target = createDesignEditor().editor
  await openFigBytes(target, await serializeDocument(editor))
  const reopened = target.graph.getChildren(target.state.currentPageId)
  for (const layer of [photo, border]) {
    expect(getAltText(reopened.find(node => node.name === layer.name)!)).toEqual(getAltText(layer))
  }
  editor.undoAction()
  expect(getAltText(border).decorative).toBe(false)
  expect(getAltText(photo).text).toBe(text)
  editor.undoAction()
  expect(photo.pluginData).toEqual(other)
  expect(editor.undo.canUndo).toBe(false)
})

function picturePaint(editor: ReturnType<typeof createDesignEditor>['editor'], id: number) {
  return stillFramePaint(editor.storeImage(new Uint8Array([137, 80, 78, 71, id])))
}

function differentPictures(which = 'first') {
  const { editor, graph, page: first } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const page = which === 'first' ? first : graph.addPage('Second')
  const component = graph.createNode('COMPONENT', page.id)
  const original = graph.createNode('RECTANGLE', component.id, { fills: [picturePaint(editor, 1)] })
  const instance = graph.createInstance(component.id, page.id, { x: 200 })!
  const copy = graph.getChildren(instance.id)[0]!
  editor.updateNodeWithUndo(copy.id, { fills: [picturePaint(editor, 2)] }, 'Replace picture')
  return { editor, component, original, instance, copy }
}

test.each(['first', 'second'])('a different picture in an instance keeps its description on the %s page', async which => {
  const { editor } = differentPictures(which)
  const reopen = async () => {
    await openFigBytes(editor, await serializeDocument(editor))
    if (which === 'second') await editor.switchPage(editor.graph.getPages()[1]!.id)
    const roots = editor.graph.getChildren(editor.state.currentPageId)
    const picture = (type: string) => editor.graph.getChildren(roots.find(node => node.type === type)!.id)[0]!
    return { original: picture('COMPONENT'), copy: picture('INSTANCE') }
  }
  const { original, copy } = await reopen()
  expect(copy.fills[0]!.imageHash).not.toBe(original.fills[0]!.imageHash)
  setAltText(editor, original.id, { decorative: true })
  setAltText(editor, copy.id, { text: 'A duck' })
  const saved = await reopen()
  expect(getAltText(saved.original)).toEqual({ text: '', decorative: true })
  expect(getAltText(saved.copy)).toEqual({ text: 'A duck', decorative: false })
  setAltText(editor, saved.copy.id, {})
  editor.undoAction()
  expect(getAltText((await reopen()).copy)).toEqual({ text: 'A duck', decorative: false })
})

test.each(['before reopening', 'during export'])('deleting a component picture %s removes its instance description from the shared file', async when => {
  const { editor, original, instance, copy } = differentPictures()
  const text = '123 Example Street'
  setAltText(editor, copy.id, { text })
  await openFigBytes(editor, await serializeDocument(editor))
  expect(getAltText(editor.graph.getChildren(instance.id)[0]!).text).toBe(text)
  editor.select([original.id])
  const writing = when === 'during export' ? serializeDocument(editor, true) : undefined
  editor.deleteSelected()
  // Older files still have the deleted layer's description on the instance.
  if (!writing) await openFigBytes(editor, await exportFigFile(editor.graph))
  const bytes = await (writing ?? serializeDocument(editor, true))
  const recipient = await parseFigFile(new Uint8Array(bytes).buffer, { populate: 'all' })
  expect(recipient.getChildren(instance.id)).toHaveLength(0)
  expect(recipient.getNode(instance.id)!.pluginData.map(entry => entry.value)).not.toContain(text)
})

test('duplicating after undo cannot restore a private description from the last autosave', async () => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const component = graph.createNode('COMPONENT', page.id)
  graph.createNode('RECTANGLE', component.id, { fills: [picturePaint(editor, 1)] })
  const instance = graph.createInstance(component.id, page.id)!
  const copy = graph.getChildren(instance.id)[0]!
  const text = '123 Example Street'
  setAltText(editor, copy.id, { text })
  await serializeDocument(editor)
  expect(instance.pluginData.map(entry => entry.value)).toContain(text)
  editor.undoAction()
  expect(getAltText(copy).text).toBe('')
  editor.select([instance.id])
  editor.duplicateSelected()
  const bytes = await serializeDocument(editor, true)
  const recipient = await parseFigFile(new Uint8Array(bytes).buffer, { populate: 'all' })
  const instances = recipient.getInstances(component.id)
  expect(instances).toHaveLength(2)
  for (const layer of instances) expect(layer.pluginData.map(entry => entry.value)).not.toContain(text)
})

test('undoing deletion of a saved instance cannot bring back an undone description from autosave', async () => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const component = graph.createNode('COMPONENT', page.id)
  graph.createNode('RECTANGLE', component.id, { fills: [picturePaint(editor, 1)] })
  const { id } = graph.createInstance(component.id, page.id)!
  await openFigBytes(editor, await serializeDocument(editor))
  const copy = () => editor.graph.getChildren(id)[0]!
  const text = '123 Example Street'
  setAltText(editor, copy().id, { text })
  await serializeDocument(editor)
  expect(editor.graph.getNode(id)!.pluginData.map(entry => entry.value)).toContain(text)
  editor.undoAction()
  expect(getAltText(copy()).text).toBe('')
  editor.select([id])
  editor.deleteSelected()
  expect(editor.graph.getNode(id)).toBeUndefined()
  editor.undoAction()
  expect(getAltText(copy()).text).toBe('')
  const bytes = await serializeDocument(editor, true)
  const recipient = await parseFigFile(new Uint8Array(bytes).buffer, { populate: 'all' })
  expect(recipient.getNode(id)!.pluginData.map(entry => entry.value)).not.toContain(text)
  expect(getAltText(copy()).text).toBe('')
})

test('an older file with a detached override marker still opens with the replacement description', async () => {
  const { editor, instance, original, copy } = differentPictures()
  setAltText(editor, original.id, { decorative: true })
  setAltText(editor, copy.id, { text: 'A duck' })
  await serializeDocument(editor)
  // Earlier exports kept the detached picture's marker on the component layer.
  editor.graph.updateNode(original.id, { pluginData: original.pluginData.concat({
    pluginId: DESIGN_PLUGIN_ID, key: 'alt-override', value: '1',
  }) })
  await openFigBytes(editor, await exportFigFile(editor.graph))
  expect(getAltText(editor.graph.getChildren(instance.id)[0]!)).toEqual({ text: 'A duck', decorative: false })
})

test.each(['before export', 'during export'])('detaching and deleting a picture %s leaves no description on the shared frame', async when => {
  const { editor, instance, copy } = differentPictures()
  const text = '123 Example Street'
  setAltText(editor, copy.id, { text })
  await openFigBytes(editor, await serializeDocument(editor))
  const writing = when === 'during export' ? serializeDocument(editor, true) : undefined
  editor.select([instance.id])
  editor.detachInstance()
  const picture = editor.graph.getChildren(instance.id)[0]!
  expect(getAltText(picture).text).toBe(text)
  editor.select([picture.id])
  editor.deleteSelected()
  const bytes = await (writing ?? serializeDocument(editor, true))
  const recipient = await parseFigFile(new Uint8Array(bytes).buffer, { populate: 'all' })
  const frame = recipient.getNode(instance.id)!
  expect(frame).toMatchObject({ type: 'FRAME', childIds: [] })
  expect(frame.pluginData.map(entry => entry.value)).not.toContain(text)
})

async function pasteInAnotherTab(description?: string) {
  const { editor, component, instance, original, copy } = differentPictures()
  setAltText(editor, original.id, { decorative: true })
  if (description) setAltText(editor, copy.id, { text: description })
  await readyToCopy()
  editor.select([component.id, instance.id])
  const cut = createLayerClipboard(editor).cut()!
  const target = createDesignEditor().editor
  onTestFinished(() => target.dispose())
  await createLayerClipboard(target).paste({ html: await cut.whole, text: cut.text, files: [] })
  function picture() {
    const roots = target.graph.getChildren(target.state.currentPageId)
    return target.graph.getChildren(roots.find(node => node.type === 'INSTANCE')!.id)[0]!
  }
  expect(picture().fills[0]!.imageHash).toBe(copy.fills[0]!.imageHash)
  return { target, picture }
}

test('cutting a component and instance into another tab keeps the replacement description', async () => {
  const { target, picture } = await pasteInAnotherTab('A duck')
  expect.soft(getAltText(picture())).toEqual({ text: 'A duck', decorative: false })
  target.undoAction()
  expect(target.graph.getChildren(target.state.currentPageId)).toHaveLength(0)
  target.redoAction()
  expect.soft(getAltText(picture())).toEqual({ text: 'A duck', decorative: false })
  await openFigBytes(target, await serializeDocument(target))
  expect(getAltText(picture())).toEqual({ text: 'A duck', decorative: false })
})

test.each(['autosave', 'shared file'])('an instance described after cross-tab paste survives the %s', async save => {
  const { target, picture } = await pasteInAnotherTab()
  setAltText(target, picture().id, { text: 'A duck' })
  await openFigBytes(target, await serializeDocument(target, save === 'shared file'))
  expect(getAltText(picture())).toEqual({ text: 'A duck', decorative: false })
})

test('duplicating a pasted component layer keeps both instance descriptions distinct', async () => {
  const { target, picture } = await pasteInAnotherTab('A duck')
  const first = picture()
  target.select([first.componentId!])
  target.duplicateSelected()
  target.graph.syncInstances(target.graph.getNode(first.componentId!)!.parentId!)
  const copies = target.graph.getChildren(first.parentId!)
  expect(copies).toHaveLength(2)
  setAltText(target, copies[1]!.id, { text: 'A lake' })
  await openFigBytes(target, await serializeDocument(target, true))
  expect(target.graph.getChildren(picture().parentId!).map(node => getAltText(node).text)).toEqual(['A duck', 'A lake'])
})

test.each(['reopen', 'clone', 'reopen with a replaced picture'])('an outer instance follows nested descriptions after %s', async action => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const inner = graph.createNode('COMPONENT', page.id)
  graph.createNode('RECTANGLE', inner.id, { fills: [picturePaint(editor, 1)] })
  const outer = graph.createNode('COMPONENT', page.id)
  const nested = graph.createInstance(inner.id, outer.id)!
  const source = () => editor.graph.getChildren(nested.id)[0]!
  if (action === 'reopen with a replaced picture') {
    editor.updateNodeWithUndo(source().id, { fills: [picturePaint(editor, 2)] }, 'Replace picture')
  }
  setAltText(editor, source().id, { text: 'A duck' })
  const instance = graph.createInstance(outer.id, page.id)!
  const copy = () => editor.graph.getChildren(editor.graph.getChildren(instance.id)[0]!.id)[0]!
  const reopen = async () => openFigBytes(editor, await serializeDocument(editor, true))
  if (action !== 'clone') await reopen()
  expect(getAltText(copy()).text).toBe('A duck')
  for (const text of ['A lake', '']) {
    setAltText(editor, source().id, { text })
    await reopen()
    expect(getAltText(copy()).text).toBe(text)
    expect(editor.graph.getNode(instance.id)!.pluginData.map(entry => entry.value)).not.toContain('A duck')
  }
})

test('an explicit description wins over a nested instance’s decorative mark across repeated saves', async () => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const inner = graph.createNode('COMPONENT', page.id)
  graph.createNode('RECTANGLE', inner.id, { fills: [picturePaint(editor, 1)] })
  const outer = graph.createNode('COMPONENT', page.id)
  const nested = graph.createInstance(inner.id, outer.id)!
  const instance = graph.createInstance(outer.id, page.id)!
  const replacement = () => editor.graph.getChildren(editor.graph.getChildren(instance.id)[0]!.id)[0]!
  editor.updateNodeWithUndo(replacement().id, { fills: [picturePaint(editor, 2)] }, 'Replace picture')
  setAltText(editor, nested.childIds[0]!, { decorative: true })
  setAltText(editor, replacement().id, { text: 'A duck' })
  for (let i = 0; i < 2; i++) {
    await openFigBytes(editor, await serializeDocument(editor, true))
    expect.soft(getAltText(replacement())).toEqual({ text: 'A duck', decorative: false })
    expect(getAltText(editor.graph.getChildren(nested.id)[0]!).decorative).toBe(true)
  }
})

test('cutting and pasting a component with its instance keeps the different picture description', async () => {
  const { editor, component, instance, original, copy } = differentPictures()
  setAltText(editor, original.id, { decorative: true })
  setAltText(editor, copy.id, { text: 'A duck' })
  await readyToCopy()
  const clipboard = createLayerClipboard(editor)
  editor.select([component.id, instance.id])
  const cut = clipboard.cut()!
  await cut.whole
  await clipboard.paste({ ...cut, files: [] })
  const pasted = editor.getSelectedNodes().find(node => node.type === 'INSTANCE')!
  await openFigBytes(editor, await serializeDocument(editor))
  const picture = editor.graph.getChildren(pasted.id)[0]!
  expect(picture.fills[0]!.imageHash).toBe(copy.fills[0]!.imageHash)
  expect(getAltText(picture)).toEqual({ text: 'A duck', decorative: false })
})

test('a different instance picture does not inherit Decorative when reopened', async () => {
  const { editor, instance, original } = differentPictures()
  setAltText(editor, original.id, { decorative: true })
  await openFigBytes(editor, await exportFigFile(editor.graph))
  const picture = editor.graph.getChildren(instance.id)[0]!
  expect(auditDesign(editor.graph, editor.state.currentPageId).pictures.map(issue => issue.nodeId)).toEqual([picture.id])
})

test.each(['page', 'component'])('an instance root on a %s keeps its own image description when the component is described', async parent => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const frame = graph.createNode('FRAME', page.id, { fills: [picturePaint(editor, 1)] })
  editor.select([frame.id])
  editor.createComponentFromSelection()
  expect(frame.type).toBe('COMPONENT')
  const owner = parent === 'page' ? page : graph.createNode('COMPONENT', page.id)
  const id = editor.createInstanceFromComponent(frame.id, 200, 0, owner.id)!
  const instance = () => editor.graph.getNode(id)!
  setAltText(editor, id, { text: 'A duck' })
  const outer = parent === 'component' && graph.createInstance(owner.id, page.id)
  if (outer) setAltText(editor, outer.childIds[0]!, { text: 'A pond' })
  setAltText(editor, frame.id, { text: 'A lake' })
  expect.soft(getAltText(instance()).text).toBe('A duck')
  await openFigBytes(editor, await serializeDocument(editor))
  setAltText(editor, frame.id, { decorative: true })
  await openFigBytes(editor, await serializeDocument(editor, true))
  expect(getAltText(instance())).toEqual({ text: 'A duck', decorative: false })
  if (outer) expect(getAltText(editor.graph.getChildren(outer.id)[0]!).text).toBe('A pond')
})

test('the live audit follows component descriptions on existing copies until edited independently', () => {
  const { editor, graph, page } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  const component = graph.createNode('COMPONENT', page.id)
  const original = graph.createNode('RECTANGLE', component.id, { fills: [picturePaint(editor, 1)] })
  const instance = graph.createInstance(component.id, page.id, { x: 200 })!
  const missing = () => auditDesign(graph, page.id).pictures.map(issue => issue.nodeId)
  expect(missing()).toContain(instance.childIds[0])
  setAltText(editor, original.id, { text: 'Lake' })
  expect(missing()).toEqual([])
  editor.undoAction()
  expect(missing()).toContain(instance.childIds[0])
  setAltText(editor, instance.childIds[0]!, {})
  setAltText(editor, original.id, { decorative: true })
  expect(missing()).toEqual(instance.childIds)
})

test('only visible pictures on the audited page need a description or decorative mark', () => {
  const { editor, graph, page } = createDesignEditor()
  const photo = graph.createNode('RECTANGLE', page.id, { name: 'Lake', fills: [image, image] })
  const frame = graph.createNode('FRAME', page.id, { visible: false })
  graph.createNode('RECTANGLE', frame.id, { fills: [image] })
  graph.createNode('RECTANGLE', page.id, { visible: false, fills: [image] })
  graph.createNode('RECTANGLE', page.id, { fills: [{ ...image, opacity: 0 }, { ...image, visible: false }] })
  graph.createNode('RECTANGLE', graph.addPage('Second').id, { fills: [image] })
  const pictures = () => auditDesign(graph, page.id).pictures
  expect(pictures()).toEqual([{ nodeId: photo.id, nodeName: 'Lake' }])
  setAltText(editor, photo.id, { text: ' Lake in winter ' })
  expect(getAltText(photo).text).toBe('Lake in winter')
  expect(pictures()).toEqual([])
  setAltText(editor, photo.id, { decorative: true })
  expect(getAltText(photo)).toEqual({ text: '', decorative: true })
  expect(pictures()).toEqual([])
  setAltText(editor, photo.id, { text: '  ' })
  expect(pictures()).toHaveLength(1)
  editor.undoAction()
  expect(getAltText(photo).decorative).toBe(true)
})

test('AA uses unrounded contrast and the large and bold size boundaries', () => {
  const { graph, page } = createDesignEditor()
  const frame = graph.createNode('FRAME', page.id, { fills: [solid(255)] })
  const group = graph.createNode('GROUP', frame.id)
  function sample(grey: number, fontSize = 16, fontWeight = 400) {
    return graph.createNode('TEXT', group.id, { name: 'Heading', text: 'Hi', fontSize, fontWeight, fills: [solid(grey)] })
  }
  const light = sample(153)
  sample(144, 24, 700) // 3.2 : 1
  sample(144, 24)
  sample(144, 18.67, 700)
  const small = sample(144, 18.66, 700)
  const large = sample(153, 24)
  sample(117) // 4.6 : 1
  const near = sample(120) // 4.4 : 1
  const borderline = sample(119) // rounds to 4.5
  const { contrast } = auditDesign(graph, page.id)
  expect(contrast.map(issue => issue.nodeId)).toEqual([light.id, small.id, large.id, near.id, borderline.id])
  expect(contrast[0]).toMatchObject({ nodeName: 'Heading', required: 4.5 })
  expect(contrast[0]!.ratio).toBeCloseTo(2.85, 2)
  expect(contrast[2]!.required).toBe(3)
})

test('opacity and colour alpha are composited before measuring, with no guesses behind pictures or gradients', () => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { fills: [solid(255)] })
  for (const fill of [solid(0, 0.5), solid(0, 1, 0.5)]) {
    graph.createNode('TEXT', paper.id, { text: 'Hi', fills: [solid(255, 0), fill] })
  }
  graph.createNode('TEXT', paper.id, { text: 'Hi', opacity: 0.5, fills: [solid(0)] })
  for (const fill of [image, { ...solid(255), type: 'GRADIENT_LINEAR' as const }]) {
    const cover = graph.createNode('FRAME', paper.id, { fills: [fill] })
    graph.createNode('TEXT', cover.id, { text: 'Hi', fills: [solid(153)] })
  }
  graph.createNode('TEXT', page.id, { text: 'Hi', fills: [solid(153)] })
  graph.createNode('TEXT', paper.id, { text: 'Hi', visible: false, fills: [solid(153)] })
  const { contrast } = auditDesign(graph, page.id)
  expect(contrast).toHaveLength(3)
  for (const issue of contrast) expect(issue.ratio).toBeCloseTo(3.98, 2)
})

test('the nearest background can be translucent only when the colour behind it is known', () => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { fills: [solid(255)] })
  for (const parent of [page, paper]) {
    const shade = graph.createNode('FRAME', parent.id, { fills: [solid(0, 0.5)] })
    graph.createNode('TEXT', shade.id, { text: 'Hi', fills: [solid(255)] })
  }
  const { contrast } = auditDesign(graph, page.id)
  expect(contrast).toHaveLength(1)
  expect(contrast[0]!.ratio).toBeCloseTo(3.98, 2)
})

test.each([image, { ...solid(255), type: 'GRADIENT_LINEAR' as const }])(
  'only text overlapping a previously painted $type loses its known background', fill => {
    const { graph, page } = createDesignEditor()
    const paper = graph.createNode('FRAME', page.id, { fills: [solid(255)], width: 500 })
    const label = { text: 'Hi', fills: [solid(153)] }
    const before = graph.createNode('TEXT', paper.id, label)
    graph.createNode('RECTANGLE', paper.id, { fills: [fill], width: 100 })
    graph.createNode('TEXT', paper.id, { ...label, x: 90 })
    graph.createNode('RECTANGLE', paper.id, { x: 100, fills: [fill], visible: false })
    const group = graph.createNode('GROUP', paper.id, { x: 50 })
    graph.createNode('TEXT', group.id, { ...label, x: 5 })
    const beside = graph.createNode('TEXT', group.id, { ...label, x: 50 })
    expect(auditDesign(graph, page.id).contrast.map(row => row.nodeId)).toEqual([before.id, beside.id])
  })

test.each([16, 255])('text at grey %i uses the black rectangle behind it inside a white frame', grey => {
  const { graph, page } = createDesignEditor()
  const frame = graph.createNode('FRAME', page.id, { fills: [solid(255)], width: 400 })
  graph.createNode('RECTANGLE', frame.id, { x: 50, width: 200, fills: [solid(0)] })
  const text = graph.createNode('TEXT', frame.id, { x: 75, text: 'Sale', fills: [solid(grey)] })
  const { contrast } = auditDesign(graph, page.id)
  expect(contrast.map(row => row.nodeId)).toEqual(grey === 255 ? [] : [text.id])
  if (grey === 16) expect(contrast[0]!.ratio).toBeCloseTo(1.1, 2)
})

test('white lettering on the Bake Sale flyer is checked against the rounded cream menu card', async () => {
  useLocalFonts()
  const { graph, root } = await layOutTemplate(readFileSync('templates/flyer-bake-sale.jsx', 'utf8'))
  const heading = graph.flattenTree(root.id).find(({ node }) => node.text === 'On the table')!.node
  graph.updateNode(heading.id, { fills: [solid(255)] })
  const issue = auditDesign(graph, root.parentId!).contrast.find(row => row.nodeId === heading.id)
  expect(issue?.ratio).toBeCloseTo(1.27, 2)
  expect(issue?.required).toBe(3)
})

test('the centred Pool Party date fits the yellow pill even though its text box crosses the corners', async () => {
  useLocalFonts()
  const { graph, root } = await layOutTemplate(readFileSync('templates/invitation-pool-party.jsx', 'utf8'))
  const date = graph.flattenTree(root.id).find(({ node }) => node.text === 'Sat, July 17')!.node
  graph.updateNode(date.id, { fills: [solid(255)] })
  const issue = auditDesign(graph, root.parentId!).contrast.find(row => row.nodeId === date.id)
  expect(issue?.ratio).toBeCloseTo(1.26, 2)
})

test('a rounded rectangle covers text inside the arc and at its square corner, but not across the arc', () => {
  const { graph, page } = createDesignEditor()
  graph.createNode('RECTANGLE', page.id, { width: 200, height: 100, independentCorners: true,
    topLeftRadius: 40, fills: [solid(255)] })
  const label = (x: number, y: number) => graph.createNode('TEXT', page.id,
    { x, y, width: 40, height: 20, text: 'Hi', fills: [solid(204)] })
  label(11, 11)
  const inside = label(12, 12)
  const square = label(160, 0)
  expect(auditDesign(graph, page.id).contrast.map(row => row.nodeId)).toEqual([inside.id, square.id])
})

test('clipping a pill keeps the curve at its original left edge', () => {
  const { graph, page } = createDesignEditor()
  const clip = graph.createNode('FRAME', page.id, { width: 100, height: 40, clipsContent: true })
  graph.createNode('RECTANGLE', clip.id, { x: -20, width: 120, height: 40, cornerRadius: 9999, fills: [solid(255)] })
  const label = { text: 'Hi', width: 20, height: 20, fills: [solid(204)] }
  const inside = graph.createNode('TEXT', page.id, label)
  graph.createNode('TEXT', page.id, { ...label, x: 80 })
  expect(auditDesign(graph, page.id).contrast.map(row => row.nodeId)).toEqual([inside.id])
})

test('only a fully opaque rectangle covering both layers hides the picture and contrast issues', () => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { width: 200, height: 100, fills: [solid(255)] })
  const picture = graph.createNode('RECTANGLE', paper.id, { width: 100, height: 100, fills: [image] })
  const text = graph.createNode('TEXT', paper.id, { x: 100, width: 100, height: 100, text: 'Hi', fills: [solid(204)] })
  const clip = graph.createNode('FRAME', paper.id, { width: 200, height: 100, clipsContent: true })
  const cover = graph.createNode('RECTANGLE', clip.id, { width: 200, height: 100, fills: [solid(0)], opacity: 0.5 })
  const check = () => auditDesign(graph, page.id)
  const both = { pictures: [{ nodeId: picture.id }], contrast: [{ nodeId: text.id }] }
  expect(check()).toMatchObject(both)
  graph.updateNode(cover.id, { opacity: 1 })
  graph.updateNode(clip.id, { cornerRadius: 20 })
  expect(check()).toMatchObject(both)
  graph.updateNode(clip.id, { cornerRadius: 0 })
  graph.updateNode(cover.id, { width: 199 })
  expect.soft(check()).toMatchObject({ pictures: [], contrast: [{ nodeId: text.id }] })
  graph.updateNode(cover.id, { width: 200 })
  expect(check()).toEqual({ pictures: [], contrast: [] })
})

test.each(['fill', 'layer'])('white at 75% %s opacity fades black lettering on white', opacity => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { fills: [solid(255)] })
  graph.createNode('TEXT', paper.id, { text: 'Hello', fills: [solid(0)] })
  graph.createNode('RECTANGLE', paper.id, opacity === 'fill'
    ? { fills: [solid(255, 0.75)] } : { fills: [solid(255)], opacity: 0.75 })
  expect(auditDesign(graph, page.id).contrast[0]?.ratio).toBeCloseTo(1.83, 2)
})

test.each([true, false])('a cover in a translucent group hides earlier siblings only when it paints (mask %s)', isMask => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { width: 200, fills: [solid(255)] })
  const group = graph.createNode('GROUP', paper.id, { opacity: isMask ? 1 : 0.5 })
  const picture = graph.createNode('RECTANGLE', group.id, { fills: [image] })
  const text = graph.createNode('TEXT', group.id, { x: 100, text: 'Hi', fills: [solid(204)] })
  graph.createNode('RECTANGLE', group.id, { width: 200, fills: [solid(255)], isMask })
  expect(auditDesign(graph, page.id)).toMatchObject(isMask
    ? { pictures: [{ nodeId: picture.id }], contrast: [{ nodeId: text.id }] }
    : { pictures: [], contrast: [] })
})

test.each(['layer', 'fill'])('an alpha mask at 25% %s opacity fades black text on white', opacity => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { fills: [solid(255)] })
  graph.createNode('RECTANGLE', paper.id, {
    isMask: true, maskType: 'ALPHA', opacity: opacity === 'layer' ? 0.25 : 1,
    fills: [solid(0, opacity === 'fill' ? 0.25 : 1)],
  })
  graph.createNode('TEXT', paper.id, { text: 'Hi', fills: [solid(0)] })
  expect(auditDesign(graph, page.id).contrast[0]?.ratio).toBeCloseTo(1.83, 2)
})

test.each(['layer', 'fill'])('a zero-opacity alpha mask %s hides both picture and text issues', opacity => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { width: 200, fills: [solid(255)] })
  const mask = graph.createNode('RECTANGLE', paper.id, { isMask: true, maskType: 'ALPHA', width: 200, fills: [solid(0)] })
  graph.createNode('RECTANGLE', paper.id, { fills: [image] })
  graph.createNode('TEXT', paper.id, { x: 100, text: 'Hi', fills: [solid(204)] })
  expect(auditDesign(graph, page.id)).toMatchObject({ pictures: [{}], contrast: [{}] })
  graph.updateNode(mask.id, opacity === 'layer' ? { opacity: 0 } : { fills: [solid(0, 0)] })
  expect(auditDesign(graph, page.id)).toEqual({ pictures: [], contrast: [] })
})

test.each(['hidden', 'unpainted'])('an alpha mask group with only %s children hides masked issues', kind => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { width: 200, fills: [solid(255)] })
  const mask = graph.createNode('GROUP', paper.id, { isMask: true, maskType: 'ALPHA', width: 200 })
  const child = graph.createNode('RECTANGLE', mask.id, { width: 200, fills: [solid(0)] })
  graph.createNode('RECTANGLE', paper.id, { fills: [image] })
  graph.createNode('TEXT', paper.id, { x: 100, text: 'Hi', fills: [solid(204)] })
  expect(auditDesign(graph, page.id)).toMatchObject({ pictures: [{}], contrast: [{}] })
  graph.updateNode(child.id, kind === 'hidden' ? { visible: false } : { fills: [] })
  expect(auditDesign(graph, page.id)).toEqual({ pictures: [], contrast: [] })
})

test('whitespace in a translucent overlay leaves the contrast warning visible', () => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { fills: [solid(255)] })
  graph.createNode('TEXT', paper.id, { text: 'Hello', fills: [solid(0)] })
  const cover = graph.createNode('FRAME', paper.id, { fills: [solid(255)], opacity: 0.75 })
  expect(auditDesign(graph, page.id).contrast[0]?.ratio).toBeCloseTo(1.83, 2)
  graph.createNode('TEXT', cover.id, { text: '  \n ', fills: [solid(0)] })
  expect(auditDesign(graph, page.id).contrast[0]?.ratio).toBeCloseTo(1.83, 2)
})

test('a disabled effect on an empty layer leaves the overlay contrast warning visible', () => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { fills: [solid(255)] })
  graph.createNode('TEXT', paper.id, { text: 'Hello', fills: [solid(0)] })
  const cover = graph.createNode('FRAME', paper.id, { fills: [solid(255)], opacity: 0.75 })
  graph.createNode('RECTANGLE', cover.id, { fills: [], effects: [
    { type: 'LAYER_BLUR', radius: 6, visible: false, color: solid(0).color, offset: { x: 0, y: 0 }, spread: 0 },
  ] })
  expect(auditDesign(graph, page.id).contrast[0]?.ratio).toBeCloseTo(1.83, 2)
})

test('an opaque frame with a child still hides earlier siblings inside a translucent group', () => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { width: 200, fills: [solid(255)] })
  const group = graph.createNode('GROUP', paper.id, { opacity: 0.5 })
  graph.createNode('RECTANGLE', group.id, { fills: [image] })
  graph.createNode('TEXT', group.id, { x: 100, text: 'Hi', fills: [solid(204)] })
  const cover = graph.createNode('FRAME', group.id, { width: 200, fills: [solid(255)] })
  graph.createNode('RECTANGLE', cover.id, { width: 10, fills: [solid(0)] })
  expect(auditDesign(graph, page.id)).toEqual({ pictures: [], contrast: [] })
})

test.each(['FRAME', 'RECTANGLE'] as const)('an empty overlapping %s leaves the tint over black text unchanged', type => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { fills: [solid(255)] })
  graph.createNode('TEXT', paper.id, { text: 'Hello', fills: [solid(0)] })
  const cover = graph.createNode('FRAME', paper.id, { fills: [solid(255)], opacity: 0.75 })
  expect(auditDesign(graph, page.id).contrast[0]?.ratio).toBeCloseTo(1.83, 2)
  graph.createNode(type, cover.id, { fills: [], strokes: [] })
  expect(auditDesign(graph, page.id).contrast[0]?.ratio).toBeCloseTo(1.83, 2)
})

test('a cover clipped to a small mask leaves the picture and pale text beside it visible', () => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { width: 300, fills: [solid(255)] })
  const picture = graph.createNode('RECTANGLE', paper.id, { fills: [image] })
  const text = graph.createNode('TEXT', paper.id, { x: 100, text: 'Hi', fills: [solid(204)] })
  graph.createNode('RECTANGLE', paper.id, { x: 200, fills: [image] })
  graph.createNode('RECTANGLE', paper.id, { x: 200, isMask: true, fills: [solid(0)] })
  graph.createNode('RECTANGLE', paper.id, { width: 300, fills: [solid(0)] })
  expect(auditDesign(graph, page.id)).toMatchObject({ pictures: [{ nodeId: picture.id }], contrast: [{ nodeId: text.id }] })
})

test('a translucent foreground frame still fades text when a child is beside it', () => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { width: 200, fills: [solid(255)] })
  graph.createNode('TEXT', paper.id, { text: 'Hello', fills: [solid(0)] })
  const cover = graph.createNode('FRAME', paper.id, { width: 200, fills: [solid(255)], opacity: 0.75 })
  graph.createNode('RECTANGLE', cover.id, { x: 100, fills: [solid(0)] })
  expect(auditDesign(graph, page.id).contrast[0]?.ratio).toBeCloseTo(1.83, 2)
})

test('a round clip hides pictures outside the curve and keeps one crossing it', () => {
  const { graph, page } = createDesignEditor()
  const frame = graph.createNode('FRAME', page.id, { width: 100, height: 100, clipsContent: true, cornerRadius: 50 })
  const picture = (x: number) => graph.createNode('RECTANGLE', frame.id, { x, y: x, width: 10, height: 10, fills: [image] })
  picture(0)
  const visible = picture(5)
  expect(auditDesign(graph, page.id).pictures.map(row => row.nodeId)).toEqual([visible.id])
})

test('a solid can hide a picture, but a partly covered text has no single background', () => {
  const { graph, page } = createDesignEditor()
  const frame = graph.createNode('FRAME', page.id, { fills: [solid(255)], width: 500 })
  graph.createNode('RECTANGLE', frame.id, { fills: [image] })
  graph.createNode('RECTANGLE', frame.id, { width: 200, fills: [solid(0)] })
  const group = graph.createNode('GROUP', frame.id)
  const covered = graph.createNode('TEXT', group.id, { text: 'Dark', fills: [solid(0)] })
  graph.createNode('TEXT', frame.id, { x: 150, text: 'Across', fills: [solid(255)] })
  const beside = graph.createNode('TEXT', frame.id, { x: 250, text: 'Beside', fills: [solid(255)] })
  expect(auditDesign(graph, page.id).contrast.map(row => row.nodeId)).toEqual([covered.id, beside.id])
})

test('character fills and sizes determine contrast once per text, including fully styled sentences', () => {
  const { graph, page } = createDesignEditor()
  const frame = graph.createNode('FRAME', page.id, { fills: [solid(255)] })
  const pale = { fills: [solid(204)] }
  const first = graph.createNode('TEXT', frame.id, { text: 'A duck.', styleRuns: [{ start: 0, length: 7, style: pale }] })
  const mixed = graph.createNode('TEXT', frame.id, { text: 'A duck.', fontSize: 24, styleRuns: [
    { start: 1, length: 1, style: pale },
    { start: 2, length: 4, style: { fontSize: 14, fills: [solid(144)] } },
    { start: 6, length: 1, style: pale },
  ] })
  const { contrast } = auditDesign(graph, page.id)
  expect(contrast.map(row => row.nodeId)).toEqual([first.id, mixed.id])
  expect(contrast[0]!.ratio).toBeCloseTo(1.61, 2)
  expect(contrast[1]!.required).toBe(4.5)
})

test.each([100, 75])('only the part of a picture at x=%i inside a clipping ancestor affects the audit', x => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { width: 300, fills: [solid(255)] })
  const frame = graph.createNode('FRAME', paper.id, { width: 100, clipsContent: true })
  const group = graph.createNode('GROUP', frame.id)
  const picture = graph.createNode('RECTANGLE', group.id, { x, fills: [image] })
  const beside = graph.createNode('TEXT', paper.id, { x: 100, text: 'Beside', fills: [solid(204)] })
  const { pictures, contrast } = auditDesign(graph, page.id)
  expect(pictures.map(row => row.nodeId)).toEqual(x === 100 ? [] : [picture.id])
  expect(contrast.map(row => row.nodeId)).toEqual([beside.id])
})

test('group opacity applies to both the lettering and its local background', () => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { width: 200, fills: [solid(255)] })
  const group = graph.createNode('GROUP', paper.id, { opacity: 0.5 })
  graph.createNode('TEXT', group.id, { text: 'Black', fills: [solid(0)] })
  const dark = graph.createNode('FRAME', group.id, { x: 100, fills: [solid(0)] })
  const white = graph.createNode('TEXT', dark.id, { text: 'White', fills: [solid(255)] })
  const { contrast } = auditDesign(graph, page.id)
  expect(contrast).toHaveLength(2)
  for (const row of contrast) expect(row.ratio).toBeCloseTo(3.98, 2)
  graph.updateNode(dark.id, { x: 0 })
  expect(auditDesign(graph, page.id).contrast).toMatchObject([{ nodeId: white.id, ratio: expect.closeTo(3.98, 2) }])
})

test('solid background fills are composited in paint order', () => {
  const { graph, page } = createDesignEditor()
  const back = graph.createNode('FRAME', page.id, { fills: [solid(255), solid(255)] })
  const label = { text: 'White', fills: [solid(255)] }
  graph.createNode('TEXT', back.id, label)
  const front = graph.createNode('FRAME', page.id, { fills: [solid(0), solid(255, 0.5)] })
  const visible = graph.createNode('TEXT', front.id, label)
  expect(auditDesign(graph, page.id).contrast.map(row => row.nodeId)).toEqual([visible.id])
  graph.updateNode(front.id, { x: back.width })
  const { contrast } = auditDesign(graph, page.id)
  expect(contrast).toHaveLength(2)
  expect(contrast[0]!.ratio).toBe(1)
  expect(contrast[1]!.ratio).toBeCloseTo(3.98, 2)
})

test('text that draws no glyphs has no contrast issue', () => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { fills: [solid(255)] })
  for (const text of ['', '  \n']) graph.createNode('TEXT', paper.id, { text, fills: [solid(153)] })
  expect(auditDesign(graph, page.id).contrast).toEqual([])
})

test('an opaque solid hides an earlier image from both checks', () => {
  const { graph, page } = createDesignEditor()
  const paper = graph.createNode('FRAME', page.id, { fills: [image, solid(255)] })
  graph.createNode('TEXT', paper.id, { text: 'Hi', fills: [solid(153)] })
  const { pictures, contrast } = auditDesign(graph, page.id)
  expect(pictures).toEqual([])
  expect(contrast).toHaveLength(1)
})

test('a picture deleted before its description arrives leaves no edit', () => {
  const { graph, page, editor } = createDesignEditor()
  const layer = graph.createNode('RECTANGLE', page.id, { fills: [image] })
  graph.deleteNode(layer.id)
  setAltText(editor, layer.id, { text: 'A duck' })
  expect(editor.undo.canUndo).toBe(false)
})
