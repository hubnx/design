import { expect, onTestFinished, test, vi } from 'vitest'
import { enableTyping } from '../../tests/helpers/enable-typing.ts'
import { editField } from './easy.ts'
import { createDesignEditor, findTextMatches, focusTextMatch, openFigBytes, replaceTextMatches, serializeDocument } from './index.ts'

function createEditor() {
  const { editor } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  return editor
}

test('search visits text in page, tree and character order and can stay on one page', () => {
  const { graph, state } = createEditor()
  const pageId = state.currentPageId
  const frame = graph.createNode('FRAME', pageId, { name: 'cat' })
  const last = graph.createNode('TEXT', pageId, { text: 'cat' })
  const nested = graph.createNode('TEXT', frame.id, { name: 'Title', text: '🐈cat cat' })
  const second = graph.addPage('Back')
  const back = graph.createNode('TEXT', second.id, { text: 'cat' })
  const matches = findTextMatches(graph, 'cat')
  expect(matches.map(match => match.nodeId)).toEqual([nested.id, nested.id, last.id, back.id])
  expect(matches[0]).toEqual({ pageId, nodeId: nested.id, nodeName: 'Title', text: '🐈cat cat', start: 2, end: 5, locked: false })
  expect(findTextMatches(graph, 'cat', { pageId: second.id })).toEqual(matches.slice(3))
  expect(findTextMatches(graph, '')).toEqual([])
})

test('queries are literal, optionally case sensitive, with Unicode word boundaries', () => {
  const { graph, state } = createEditor()
  graph.createNode('TEXT', state.currentPageId, { text: 'Cat cat category café écat cat2 cat_ cat. [.*]+' })
  expect(findTextMatches(graph, 'cat', { matchCase: true })).toHaveLength(6)
  expect(findTextMatches(graph, 'cat', { wholeWord: true }).map(match => match.start)).toEqual([0, 4, 37])
  expect(findTextMatches(graph, 'caf', { wholeWord: true })).toHaveLength(0)
  expect(findTextMatches(graph, 'CAFÉ', { wholeWord: true })).toHaveLength(1)
  expect(findTextMatches(graph, '[.*]+')).toHaveLength(1)
})

test('Whole word keeps combining marks with their letters on either side of a match', () => {
  const { graph, state } = createEditor()
  graph.createNode('TEXT', state.currentPageId, { text: 'cafe\u0301 e\u0301cafe cafe' })
  expect(findTextMatches(graph, 'cafe', { wholeWord: true }).map(match => match.start)).toEqual([13])
})

test('hidden layers and descendants are omitted, locked matches are counted and left alone', () => {
  const editor = createEditor()
  const { graph, state } = editor
  const hidden = graph.createNode('FRAME', state.currentPageId, { visible: false })
  graph.createNode('TEXT', hidden.id, { text: 'cat' })
  graph.createNode('TEXT', state.currentPageId, { text: 'cat', visible: false })
  const locked = graph.createNode('TEXT', state.currentPageId, { text: 'cat cat', locked: true })
  const group = graph.createNode('FRAME', state.currentPageId, { locked: true })
  const child = graph.createNode('TEXT', group.id, { text: 'cat' })
  const matches = findTextMatches(graph, 'cat')
  expect(matches.map(match => match.locked)).toEqual([true, true, true])
  expect(replaceTextMatches(editor, matches, '', 'Replace all')).toEqual({ replaced: 0, skippedLocked: 3 })
  expect(locked.text).toBe('cat cat')
  expect(child.text).toBe('cat')
  expect(editor.undo.canUndo).toBe(false)
})

test('Replace inherits the first character style, keeps surrounding runs and undoes in one step', () => {
  const editor = createEditor()
  const bold = { fontWeight: 700 }
  const italic = { italic: true }
  const red = { fills: [{ type: 'SOLID' as const, visible: true, opacity: 1, color: { r: 1, g: 0, b: 0, a: 1 } }] }
  const styleRuns = [
    { start: 0, length: 3, style: bold },
    { start: 4, length: 1, style: italic },
    { start: 8, length: 3, style: red },
  ]
  const node = editor.graph.createNode('TEXT', editor.state.currentPageId, { text: 'one cat two', styleRuns })
  replaceTextMatches(editor, findTextMatches(editor.graph, 'cat'), 'kitten', 'Replace')
  expect(node.text).toBe('one kitten two')
  expect(node.styleRuns).toEqual([
    { start: 0, length: 3, style: bold },
    { start: 4, length: 6, style: italic },
    { start: 11, length: 3, style: red },
  ])
  editor.undoAction()
  expect(editor.graph.getNode(node.id)).toMatchObject({ text: 'one cat two', styleRuns })
})

test.each(['Replace', 'Replace all'])('%s survives reopening variable-bound text and Undo restores the binding', async label => {
  const editor = createEditor()
  const { graph, state } = editor
  const brand = graph.createCollection('Brand')
  const node = graph.createNode('TEXT', state.currentPageId, { text: 'cat' })
  editor.bindVariable(node.id, 'text', graph.createVariable('Word', 'STRING', brand.id, 'cat').id)
  editor.bindVariable(node.id, 'fontSize', graph.createVariable('Size', 'FLOAT', brand.id, 40).id)
  const bindings = { ...node.boundVariables }
  editor.undo.clear()

  replaceTextMatches(editor, findTextMatches(graph, 'cat'), 'dog', label)
  const reopened = createEditor()
  await openFigBytes(reopened, await serializeDocument(editor))
  expect(reopened.graph.getChildren(reopened.state.currentPageId)[0]?.text).toBe('dog')
  expect(node.boundVariables).toEqual({ fontSize: bindings.fontSize })
  editor.undoAction()
  expect(graph.getNode(node.id)).toMatchObject({ text: 'cat', boundVariables: bindings })
  expect(editor.undo.canUndo).toBe(false)
})

test.each(['default', 'instance'])('Replace persists a component text property %s and Undo restores it', async scope => {
  const original = createEditor()
  const component = original.graph.createNode('COMPONENT', original.state.currentPageId)
  const source = original.graph.createNode('TEXT', component.id, { text: scope === 'default' ? 'cat' : 'lion' })
  const property = original.exposeComponentProperty(source.id, 'TEXT', 'Label')!
  const instance = original.graph.createInstance(component.id, original.state.currentPageId)!
  if (scope === 'instance') original.setInstanceComponentProperty(instance.id, property, 'cat')

  const editor = createEditor()
  await openFigBytes(editor, await serializeDocument(original))
  const [match] = findTextMatches(editor.graph, 'cat')
  replaceTextMatches(editor, [match!], 'dog', 'Replace')
  const reopened = createEditor()
  await openFigBytes(reopened, await serializeDocument(editor))
  expect(findTextMatches(reopened.graph, 'cat')).toHaveLength(0)
  expect(findTextMatches(reopened.graph, 'dog')).toHaveLength(scope === 'default' ? 2 : 1)
  const [main, copy] = reopened.graph.getChildren(reopened.state.currentPageId)
  expect(main!.componentPropertyDefinitions[0]!.defaultValue).toBe(scope === 'default' ? 'dog' : 'lion')
  expect(reopened.getInstanceComponentPropertyValue(copy!.id, main!.componentPropertyDefinitions[0]!)).toBe('dog')
  editor.undoAction()
  await Promise.resolve()
  const [restoredMain, restoredCopy] = editor.graph.getChildren(editor.state.currentPageId)
  expect(editor.getInstanceComponentPropertyValue(restoredCopy!.id, restoredMain!.componentPropertyDefinitions[0]!)).toBe('cat')
  expect(findTextMatches(editor.graph, 'cat')).toHaveLength(scope === 'default' ? 2 : 1)
  expect(editor.undo.canUndo).toBe(false)
})

function sharedLabels(text: string) {
  const editor = createEditor()
  const { graph, state } = editor
  const component = graph.createNode('COMPONENT', state.currentPageId)
  const first = graph.createNode('TEXT', component.id, { text })
  const second = graph.createNode('TEXT', component.id)
  const property = editor.exposeComponentProperty(first.id, 'TEXT', 'Label')!
  editor.bindComponentProperty(second.id, 'TEXT', property)
  return { editor, graph, state, component, first, second, property }
}

test.each([
  { target: 'first', custom: 'My birthday', expected: ['dog', 'My birthday'] },
  { target: 'first', custom: 'cat', expected: ['dog', 'cat'] },
  { target: 'second', custom: 'My cat', expected: ['cat', 'My dog'] },
  { target: 'both', custom: 'My cat', expected: ['dog', 'My dog'] },
])('Easy text "$custom" stays independent when replacing in $target', async ({ target, custom, expected }) => {
  const { editor, graph, component } = sharedLabels('cat')
  const page = graph.addPage('Back')
  const instance = graph.createInstance(component.id, page.id)!
  await editor.switchPage(page.id)
  const second = graph.getChildren(instance.id)[1]!
  // Retyping the default can leave an independent label with the same spelling.
  editField(editor, second, { text: '', caret: 0, inputType: 'deleteContentBackward' }, 'label')
  editField(editor, second, { text: custom, caret: custom.length, inputType: 'insertText' }, 'label')
  editor.undo.clear()

  const matches = findTextMatches(graph, 'cat', { pageId: page.id })
  const selectedId = target === 'first' ? instance.childIds[0] : second.id
  const selected = target === 'both' ? matches : matches.filter(match => match.nodeId === selectedId)
  const action = target === 'both' ? 'Replace all' : 'Replace'
  expect(replaceTextMatches(editor, selected, 'dog', action).replaced).toBe(target === 'both' ? 2 : 1)
  editor.flushComponentSync()
  expect.soft(graph.getChildren(instance.id).map(layer => layer.text)).toEqual(expected)
  const reopened = createEditor()
  await openFigBytes(reopened, await serializeDocument(editor))
  await reopened.switchPage(reopened.graph.getPages()[1]!.id)
  const copy = reopened.graph.getChildren(reopened.state.currentPageId)[0]!
  expect(reopened.graph.getChildren(copy.id).map(layer => layer.text)).toEqual(expected)
  editor.undoAction()
  editor.flushComponentSync()
  expect(graph.getChildren(instance.id).map(layer => layer.text)).toEqual(['cat', custom])
  expect(editor.undo.canUndo).toBe(false)
})

const boldSale = (start: number) => [{ start, length: 4, style: { fontWeight: 700 } }]

async function reopenFormattedLabels(text: 'inherited' | 'retyped') {
  const { editor: original, graph, state, component } = sharedLabels('cat sale')
  const instance = graph.createInstance(component.id, state.currentPageId)!
  const second = graph.getChildren(instance.id)[1]!
  original.updateNodeWithUndo(second.id, { styleRuns: boldSale(4) })
  if (text === 'retyped') {
    editField(original, second, { text: 'dog sale', caret: 3, inputType: 'insertText' }, 'label')
    expect(second.text).toBe('dog sale')
    editField(original, second, { text: 'cat sale', caret: 3, inputType: 'insertText' }, 'label')
  }
  const editor = createEditor()
  await openFigBytes(editor, await serializeDocument(original))
  const [main, copy] = editor.graph.getChildren(editor.state.currentPageId)
  const labels = () => editor.graph.getChildren(copy!.id)
  expect(labels()[1]).toMatchObject({ text: 'cat sale', styleRuns: boldSale(4) })
  return { editor, main: main!, copy: copy!, labels }
}

test('Replace all keeps reopened formatted labels following the component', async () => {
  const { editor, main, labels } = await reopenFormattedLabels('inherited')
  expect(replaceTextMatches(editor, findTextMatches(editor.graph, 'cat'), 'kitten', 'Replace all').replaced).toBe(4)
  editor.flushComponentSync()
  expect(labels()).toMatchObject([{ text: 'kitten sale' }, { text: 'kitten sale', styleRuns: boldSale(7) }])
  const match = findTextMatches(editor.graph, 'kitten').find(item => item.nodeId === main.childIds[0])!
  replaceTextMatches(editor, [match], 'dog', 'Replace')
  editor.flushComponentSync()
  expect(labels()).toMatchObject([{ text: 'dog sale' }, { text: 'dog sale', styleRuns: boldSale(4) }])
})

test('Replace preserves a formatted Easy override retyped to match the component after reopening', async () => {
  const { editor, copy, labels } = await reopenFormattedLabels('retyped')
  const match = findTextMatches(editor.graph, 'cat').find(item => item.nodeId === copy.childIds[0])!
  replaceTextMatches(editor, [match], 'kitten', 'Replace')
  editor.flushComponentSync()
  expect(labels()).toMatchObject([{ text: 'kitten sale' }, { text: 'cat sale', styleRuns: boldSale(4) }])
})

test('Replace still updates both inherited labels after reopening a formatting-only override', async () => {
  const { editor, copy, labels } = await reopenFormattedLabels('inherited')
  const match = findTextMatches(editor.graph, 'cat').find(item => item.nodeId === copy.childIds[0])!
  replaceTextMatches(editor, [match], 'kitten', 'Replace')
  editor.flushComponentSync()
  const expected = [{ text: 'kitten sale' }, { text: 'kitten sale', styleRuns: boldSale(7) }]
  expect(labels()).toMatchObject(expected)
  const reopened = createEditor()
  await openFigBytes(reopened, await serializeDocument(editor))
  const saved = reopened.graph.getChildren(reopened.state.currentPageId)[1]!
  expect(reopened.graph.getChildren(saved.id)).toMatchObject(expected)
})

test.each(['default', 'inherited', 'assigned'])('Replace moves sibling formatting with shared %s text', async scope => {
  const { editor, graph, state, component, property } = sharedLabels(scope === 'assigned' ? 'lion sale' : 'cat sale')
  const owner = scope === 'default' ? component : graph.createInstance(component.id, state.currentPageId)!
  if (scope === 'assigned') editor.setInstanceComponentProperty(owner.id, property, 'cat sale')
  const [first, second] = graph.getChildren(owner.id)
  editor.updateNodeWithUndo(second!.id, { styleRuns: boldSale(4) })
  editor.flushComponentSync()
  editor.undo.clear()

  const match = findTextMatches(graph, 'cat').find(item => item.nodeId === first!.id)!
  expect(replaceTextMatches(editor, [match], 'kitten', 'Replace').replaced).toBe(1)
  editor.flushComponentSync()
  const expected = [{ text: 'kitten sale', styleRuns: [] }, { text: 'kitten sale', styleRuns: boldSale(7) }]
  expect.soft(graph.getChildren(owner.id)).toMatchObject(expected)
  const reopened = createEditor()
  await openFigBytes(reopened, await serializeDocument(editor))
  const saved = reopened.graph.getChildren(reopened.state.currentPageId).at(-1)!
  expect(reopened.graph.getChildren(saved.id)).toMatchObject(expected)
  editor.undoAction()
  editor.flushComponentSync()
  expect(graph.getNode(second!.id)).toMatchObject({ text: 'cat sale', styleRuns: boldSale(4) })
  expect(editor.undo.canUndo).toBe(false)
})

test('Replace all discards stale matches when committing typing changes a shared default', async () => {
  const { editor, graph, state, component, first, second } = sharedLabels('cat')
  const instance = graph.createInstance(component.id, state.currentPageId)!
  enableTyping(editor)
  editor.startTextEditing(first.id)
  editor.textEditor!.selectAll()
  editor.textEditor!.insert('hello', first)
  editor.updateTextEditNode(first.id, { text: editor.textEditor!.state!.text })
  const matches = findTextMatches(graph, 'cat')
  expect(matches.map(match => match.nodeId)).toEqual([second.id, ...instance.childIds])

  const result = replaceTextMatches(editor, matches, 'dog', 'Replace all')
  expect([first.text, second.text]).toEqual(['hello', 'hello'])
  expect(result.replaced).toBe(0)
  const reopened = createEditor()
  await openFigBytes(reopened, await serializeDocument(editor))
  expect(findTextMatches(reopened.graph, 'hello')).toHaveLength(4)
  editor.undoAction()
  editor.flushComponentSync()
  expect(findTextMatches(graph, 'cat')).toHaveLength(4)
})

test('Replace protects every label of a locked instance when one match changes a shared default', async () => {
  const { editor, graph, state, component, first, second } = sharedLabels('cat')
  const instance = graph.createInstance(component.id, state.currentPageId)!
  graph.updateNode(instance.id, { locked: true })
  await Promise.resolve()
  editor.undo.clear()

  replaceTextMatches(editor, findTextMatches(graph, 'cat').slice(0, 1), 'dog', 'Replace')
  await Promise.resolve()
  expect([first.text, second.text]).toEqual(['dog', 'dog'])
  expect.soft(graph.getChildren(instance.id).map(layer => layer.text)).toEqual(['cat', 'cat'])
  const reopened = createEditor()
  await openFigBytes(reopened, await serializeDocument(editor))
  const [main, locked] = reopened.graph.getChildren(reopened.state.currentPageId)
  expect(reopened.graph.getChildren(main!.id).map(layer => layer.text)).toEqual(['dog', 'dog'])
  expect(reopened.graph.getChildren(locked!.id).map(layer => layer.text)).toEqual(['cat', 'cat'])
  editor.undoAction()
  expect(graph.getNode(instance.id)?.instanceOverrides.descendants.size).toBe(0)
  expect(editor.undo.canUndo).toBe(false)
})

test.each(['inherited', 'assigned'])('Replace all on the instance page respects a locked sibling with %s text', async scope => {
  const { editor, graph, component, second, property } = sharedLabels(scope === 'assigned' ? 'lion' : 'cat')
  graph.updateNode(second.id, { locked: true })
  const page = graph.addPage('Back')
  const instance = graph.createInstance(component.id, page.id)!
  if (scope === 'assigned') editor.setInstanceComponentProperty(instance.id, property, 'cat')
  await editor.switchPage(page.id)
  editor.undo.clear()

  const matches = findTextMatches(graph, 'cat', { pageId: page.id })
  expect(replaceTextMatches(editor, matches, 'dog', 'Replace all')).toEqual({ replaced: 1, skippedLocked: 1 })
  await Promise.resolve()
  expect.soft(graph.getChildren(instance.id).map(layer => layer.text)).toEqual(['dog', 'cat'])
  const reopened = createEditor()
  await openFigBytes(reopened, await serializeDocument(editor))
  const back = reopened.graph.getPages()[1]!
  await reopened.switchPage(back.id)
  const [copy] = reopened.graph.getChildren(back.id)
  expect(reopened.graph.getChildren(copy!.id).map(layer => layer.text)).toEqual(['dog', 'cat'])
  editor.undoAction()
  await Promise.resolve()
  expect(graph.getChildren(instance.id).map(layer => layer.text)).toEqual(['cat', 'cat'])
  expect(editor.undo.canUndo).toBe(false)
})

test('Replace all updates a shared text default once and preserves the locked instance on reopen', async () => {
  const { editor, graph, state, component } = sharedLabels('cat cat')
  const instance = graph.createInstance(component.id, state.currentPageId)!
  graph.updateNode(instance.id, { locked: true })
  await Promise.resolve()
  expect(replaceTextMatches(editor, findTextMatches(graph, 'cat'), 'kitten', 'Replace all'))
    .toEqual({ replaced: 4, skippedLocked: 4 })
  const reopened = createEditor()
  await openFigBytes(reopened, await serializeDocument(editor))
  const [main, locked] = reopened.graph.getChildren(reopened.state.currentPageId)
  expect(reopened.graph.getChildren(main!.id).map(layer => layer.text)).toEqual(['kitten kitten', 'kitten kitten'])
  expect(reopened.graph.getChildren(locked!.id).map(layer => layer.text)).toEqual(['cat cat', 'cat cat'])
})

test.each(['Replace', 'Replace all'])('%s keeps a locked source linked to its original shared text default', async action => {
  const { editor, graph, component, first, second, property } = sharedLabels('cat')
  graph.updateNode(second.id, { locked: true })
  editor.undo.clear()
  const matches = findTextMatches(graph, 'cat')
  const targets = action === 'Replace' ? matches.slice(0, 1) : matches
  expect(replaceTextMatches(editor, targets, 'dog', action))
    .toEqual({ replaced: 1, skippedLocked: targets.length - 1 })
  expect([first.text, second.text]).toEqual(['dog', 'cat'])
  expect(component.componentPropertyDefinitions[0]?.defaultValue).toBe('cat')
  expect(second.componentPropertyReferences[0]?.propertyId).toBe(property)
  const reopened = createEditor()
  await openFigBytes(reopened, await serializeDocument(editor))
  const [main] = reopened.graph.getChildren(reopened.state.currentPageId)
  expect(reopened.graph.getChildren(main!.id).map(layer => layer.text)).toEqual(['dog', 'cat'])
  editor.undoAction()
  expect(graph.getNode(first.id)).toMatchObject({ text: 'cat', componentPropertyReferences: [{ propertyId: property }] })
  expect(editor.undo.canUndo).toBe(false)
})

test('Replace all leaves an already matching replacement bound to its variable', () => {
  const editor = createEditor()
  const { graph, state } = editor
  const changed = graph.createNode('TEXT', state.currentPageId, { text: 'cat' })
  const unchanged = graph.createNode('TEXT', state.currentPageId, { text: 'Cat' })
  const variable = graph.createVariable('Word', 'STRING', graph.createCollection('Brand').id, 'Cat')
  editor.bindVariable(unchanged.id, 'text', variable.id)
  replaceTextMatches(editor, findTextMatches(graph, 'cat'), 'Cat', 'Replace all')
  expect(changed.text).toBe('Cat')
  expect(unchanged.boundVariables.text).toBe(variable.id)
})

test('Replace all updates each layer once and one undo restores all pages and selection', () => {
  const editor = createEditor()
  const { graph, state } = editor
  const first = graph.createNode('TEXT', state.currentPageId, { text: 'cat and cat' })
  const other = graph.createNode('TEXT', graph.addPage('Back').id, { text: 'cat' })
  editor.select([first.id])
  const update = vi.spyOn(editor, 'updateNodeWithUndo')
  const matches = findTextMatches(graph, 'cat')
  graph.updateNode(other.id, { locked: true })
  expect(replaceTextMatches(editor, matches, 'kitten', 'Replace all')).toEqual({ replaced: 2, skippedLocked: 1 })
  expect(other.text).toBe('cat')
  expect(first.text).toBe('kitten and kitten')
  expect(update).toHaveBeenCalledTimes(1)
  editor.undoAction()
  graph.updateNode(other.id, { locked: false })
  replaceTextMatches(editor, findTextMatches(graph, 'cat'), '', 'Replace all')
  expect(graph.getNode(first.id)?.text).toBe(' and ')
  expect(graph.getNode(other.id)?.text).toBe('')
  editor.undoAction()
  expect(graph.getNode(first.id)?.text).toBe('cat and cat')
  expect(graph.getNode(other.id)?.text).toBe('cat')
  expect(state.selectedIds).toEqual(new Set([first.id]))
  expect(editor.undo.canUndo).toBe(false)
})

test('focus switches to the matching page before selecting and zooming', async () => {
  const editor = createEditor()
  const page = editor.graph.addPage('Back')
  const node = editor.graph.createNode('TEXT', page.id, { text: 'cat' })
  const zoom = vi.spyOn(editor, 'zoomToSelection').mockImplementation(() => {
    expect(editor.state.currentPageId).toBe(page.id)
    expect(editor.state.selectedIds).toEqual(new Set([node.id]))
  })
  await focusTextMatch(editor, findTextMatches(editor.graph, 'cat')[0]!)
  expect(zoom).toHaveBeenCalledOnce()
})

test('Replace renames an unstyled shape when a sibling changes their shared label', () => {
  const { editor, graph, component, first, property } = sharedLabels('cat')
  const shape = editor.createShape('SHAPE_WITH_TEXT', 0, 0, 100, 100)
  graph.reparentNode(shape, component.id)
  graph.updateNode(shape, { name: 'cat' })
  const label = graph.getChildren(shape)[0]!
  editor.bindComponentProperty(label.id, 'TEXT', property)
  expect(label).toMatchObject({ text: 'cat', styleRuns: [] })
  const match = findTextMatches(graph, 'cat').find(item => item.nodeId === first.id)!
  expect(replaceTextMatches(editor, [match], 'dog', 'Replace').replaced).toBe(1)
  expect(label.text).toBe('dog')
  expect(graph.getNode(shape)?.name).toBe('dog')
  editor.undoAction()
  expect(graph.getNode(shape)?.name).toBe('cat')
  expect(graph.getNode(label.id)?.text).toBe('cat')
})

test('Replace renames shapes that follow their label and Undo restores both together', () => {
  const editor = createEditor()
  const { graph } = editor
  const automatic = editor.createShape('SHAPE_WITH_TEXT', 0, 0, 100, 100)
  const custom = editor.createShape('SHAPE_WITH_TEXT', 150, 0, 100, 100)
  graph.updateNode(automatic, { name: 'cat' })
  graph.updateNode(custom, { name: 'Pet', autoRename: false })
  for (const id of [automatic, custom]) graph.updateNode(graph.getChildren(id)[0]!.id, { text: 'cat' })
  replaceTextMatches(editor, findTextMatches(graph, 'cat'), 'dog', 'Replace all')
  expect(graph.getNode(automatic)?.name).toBe('dog')
  expect(graph.getNode(custom)?.name).toBe('Pet')
  editor.undoAction()
  expect(graph.getNode(automatic)?.name).toBe('cat')
  expect(graph.getChildren(automatic)[0]?.text).toBe('cat')
})

test('Replace keeps the automatic shape name with its protected label in a locked instance', async () => {
  const editor = createEditor()
  const { graph, state } = editor
  const component = graph.createNode('COMPONENT', state.currentPageId)
  const shape = editor.createShape('SHAPE_WITH_TEXT', 0, 0, 100, 100)
  graph.reparentNode(shape, component.id)
  graph.updateNode(shape, { name: 'cat' })
  graph.updateNode(graph.getChildren(shape)[0]!.id, { text: 'cat' })
  const instance = graph.createInstance(component.id, state.currentPageId)!
  graph.updateNode(instance.id, { locked: true })
  const copy = graph.getChildren(instance.id)[0]!
  await Promise.resolve()
  editor.undo.clear()

  replaceTextMatches(editor, findTextMatches(graph, 'cat').slice(0, 1), 'dog', 'Replace')
  await Promise.resolve()
  expect(graph.getNode(shape)?.name).toBe('dog')
  expect(graph.getChildren(copy.id)[0]?.text).toBe('cat')
  expect(copy.name).toBe('cat')
  const reopened = createEditor()
  await openFigBytes(reopened, await serializeDocument(editor))
  const locked = reopened.graph.getChildren(reopened.state.currentPageId)[1]!
  expect(reopened.graph.getChildren(locked.id)[0]?.name).toBe('cat')
  editor.undoAction()
  expect(graph.getNode(instance.id)?.instanceOverrides.descendants.size).toBe(0)
})

test.each(['Replace', 'Replace all'])('%s protects locked copies when a main component synchronizes', async label => {
  const editor = createEditor()
  const { graph, state } = editor
  const component = graph.createNode('COMPONENT', state.currentPageId)
  const styleRuns = [{ start: 0, length: 3, style: { fontWeight: 700 } }]
  const source = graph.createNode('TEXT', component.id, { text: 'cat', styleRuns })
  const instance = graph.createInstance(component.id, state.currentPageId)!
  graph.updateNode(instance.id, { locked: true })
  const copy = graph.getChildren(instance.id)[0]!
  await Promise.resolve()
  const matches = findTextMatches(graph, 'cat')
  const targets = label === 'Replace' ? matches.slice(0, 1) : matches
  expect(replaceTextMatches(editor, targets, 'kitten', label)).toEqual({
    replaced: 1, skippedLocked: label === 'Replace' ? 0 : 1,
  })
  await Promise.resolve()
  expect(source.text).toBe('kitten')
  expect(graph.getNode(copy.id)).toMatchObject({ text: 'cat', styleRuns })
  editor.undoAction()
  expect(graph.getNode(source.id)?.text).toBe('cat')
  expect(graph.getNode(instance.id)?.instanceOverrides.descendants.size).toBe(0)
  expect(editor.undo.canUndo).toBe(false)
  editor.redoAction()
  await Promise.resolve()
  expect(graph.getNode(source.id)?.text).toBe('kitten')
  expect(graph.getNode(copy.id)).toMatchObject({ text: 'cat', styleRuns })
})

test.each([
  ['Buy now', 'Acheter', 'Order now'],
  ['Menu', 'Menu', 'Browse'],
] as const)('Replace all on the component page preserves the French binding for "%s" across saves', async (english, translated, replacement) => {
  const original = createEditor()
  const { graph, state } = original
  const component = graph.createNode('COMPONENT', state.currentPageId)
  const source = graph.createNode('TEXT', component.id, { text: english })
  const language = graph.createCollection('Language')
  const word = graph.createVariable('Action', 'STRING', language.id, english)
  const french = original.addMode(language.id, 'French')!
  original.updateVariableValue(word.id, french, translated)
  original.bindVariable(source.id, 'text', word.id)
  const instance = graph.createInstance(component.id, graph.addPage('Back').id)!
  original.updateNodeWithUndo(instance.id, { variableModes: { [language.id]: french } })
  original.flushComponentSync()
  expect(graph.getChildren(instance.id)[0]?.text).toBe(translated)

  const editor = createEditor()
  await openFigBytes(editor, await serializeDocument(original))
  const pageId = editor.state.currentPageId
  const matches = findTextMatches(editor.graph, english, { pageId })
  expect(replaceTextMatches(editor, matches, replacement, 'Replace all').replaced).toBe(1)
  editor.flushComponentSync()
  const reopened = createEditor()
  await openFigBytes(reopened, await serializeDocument(editor))
  expect(findTextMatches(reopened.graph, replacement, { pageId: reopened.state.currentPageId })).toHaveLength(1)
  await reopened.switchPage(reopened.graph.getPages()[1]!.id)
  const copy = reopened.graph.getChildren(reopened.state.currentPageId)[0]!
  const label = reopened.graph.getChildren(copy.id)[0]!
  expect(label.text).toBe(translated)
  const action = reopened.getVariablesByType('STRING')[0]!
  expect(label.boundVariables.text).toBe(action.id)
  const mode = reopened.graph.getNodeVariableModeId(label.id, action.collectionId)
  expect(reopened.graph.variableCollections.get(action.collectionId)?.modes).toContainEqual(
    expect.objectContaining({ modeId: mode, name: 'French' }))
  reopened.updateVariableValue(action.id, mode, 'Commander')
  expect(label.text).toBe('Commander')

  editor.undoAction()
  editor.flushComponentSync()
  const restoredSource = editor.graph.getNode(matches[0]!.nodeId)!
  expect(restoredSource.text).toBe(english)
  const back = editor.graph.getPages()[1]!
  const restored = editor.graph.getChildren(back.id)[0]!
  const translation = editor.graph.getChildren(restored.id)[0]!
  expect(translation.text).toBe(translated)
  expect(translation.boundVariables.text).toBe(editor.getVariablesByType('STRING')[0]!.id)
  editor.unbindVariable(restoredSource.id, 'text')
  editor.flushComponentSync()
  expect(translation.boundVariables.text).toBeUndefined()

  // With both pages in scope, the French label is a target too if it matches.
  const all = findTextMatches(graph, english)
  expect(replaceTextMatches(original, all, replacement, 'Replace all').replaced).toBe(english === translated ? 2 : 1)
  original.flushComponentSync()
  expect(graph.getChildren(instance.id)[0]?.text).toBe(english === translated ? replacement : translated)
})

test('Replace all preserves a locked copy’s inherited text binding when its source is unbound', async () => {
  const editor = createEditor()
  const { graph, state } = editor
  const component = graph.createNode('COMPONENT', state.currentPageId)
  const source = graph.createNode('TEXT', component.id, { text: 'cat' })
  const word = graph.createVariable('Word', 'STRING', graph.createCollection('Brand').id, 'cat')
  editor.bindVariable(source.id, 'text', word.id)
  const instance = graph.createInstance(component.id, state.currentPageId)!
  graph.updateNode(instance.id, { locked: true })
  const copy = graph.getChildren(instance.id)[0]!
  await Promise.resolve()
  expect(copy.boundVariables.text).toBe(word.id)
  expect(replaceTextMatches(editor, findTextMatches(graph, 'cat'), 'dog', 'Replace all'))
    .toEqual({ replaced: 1, skippedLocked: 1 })
  await Promise.resolve()
  expect(source.text).toBe('dog')
  expect(source.boundVariables.text).toBeUndefined()
  expect(copy).toMatchObject({ text: 'cat', boundVariables: { text: word.id } })
  editor.undoAction()
  expect(graph.getNode(instance.id)?.instanceOverrides.descendants.size).toBe(0)
})

test.each(['Replace', 'Replace all'])('%s keeps instance formatting on the same word without overriding the text', async action => {
  const editor = createEditor()
  const { graph, state } = editor
  const component = graph.createNode('COMPONENT', state.currentPageId)
  const source = graph.createNode('TEXT', component.id, { text: 'cat sale' })
  const instance = graph.createInstance(component.id, state.currentPageId)!
  const copy = graph.getChildren(instance.id)[0]!
  editor.updateNodeWithUndo(copy.id, { styleRuns: boldSale(4) })
  await Promise.resolve()
  editor.undo.clear()

  const matches = findTextMatches(graph, 'cat')
  const targets = action === 'Replace' ? matches.slice(0, 1) : matches
  expect(replaceTextMatches(editor, targets, 'kitten', action).replaced).toBe(targets.length)
  await Promise.resolve()
  expect(source.styleRuns).toEqual([])
  expect(copy).toMatchObject({ text: 'kitten sale', styleRuns: boldSale(7) })
  const reopened = createEditor()
  await openFigBytes(reopened, await serializeDocument(editor))
  const saved = reopened.graph.getChildren(reopened.state.currentPageId)[1]!
  expect(reopened.graph.getChildren(saved.id)[0]).toMatchObject({ text: 'kitten sale', styleRuns: boldSale(7) })
  editor.updateNodeWithUndo(source.id, { text: 'puppies sale' })
  await Promise.resolve()
  expect(copy.text).toBe('puppies sale')
  editor.undoAction()
  editor.undoAction()
  await Promise.resolve()
  expect(graph.getNode(copy.id)).toMatchObject({ text: 'cat sale', styleRuns: boldSale(4) })
  expect(editor.undo.canUndo).toBe(false)
  editor.redoAction()
  await Promise.resolve()
  editor.updateNodeWithUndo(source.id, { text: 'puppies sale' })
  await Promise.resolve()
  expect(graph.getNode(copy.id)?.text).toBe('puppies sale')
})

test('Replace all keeps copies following the main text and styles and replaces existing overrides separately', async () => {
  const editor = createEditor()
  const { graph, state } = editor
  const component = graph.createNode('COMPONENT', state.currentPageId)
  const source = graph.createNode('TEXT', component.id, { text: 'cat' })
  const makeCopy = () => graph.getChildren(graph.createInstance(component.id, state.currentPageId)!.id)[0]!
  const linked = makeCopy()
  const custom = makeCopy()
  editor.updateNodeWithUndo(custom.id, { text: 'my cat' })
  await Promise.resolve()

  expect(replaceTextMatches(editor, findTextMatches(graph, 'cat'), 'kitten', 'Replace all').replaced).toBe(3)
  await Promise.resolve()
  expect(linked.text).toBe('kitten')
  expect(custom.text).toBe('my kitten')
  const styleRuns = [{ start: 0, length: 3, style: { fontWeight: 700 } }]
  editor.updateNodeWithUndo(source.id, { text: 'dog', styleRuns })
  await Promise.resolve()
  expect(linked).toMatchObject({ text: 'dog', styleRuns })
  expect(custom.text).toBe('my kitten')
})

test('Replace all releases a copy’s own text binding even when its value matches the main text', async () => {
  const editor = createEditor()
  const { graph, state } = editor
  const component = graph.createNode('COMPONENT', state.currentPageId)
  graph.createNode('TEXT', component.id, { text: 'cat' })
  const instance = graph.createInstance(component.id, state.currentPageId)!
  const copy = graph.getChildren(instance.id)[0]!
  const word = graph.createVariable('Word', 'STRING', graph.createCollection('Brand').id, 'cat')
  editor.bindVariable(copy.id, 'text', word.id)
  await Promise.resolve()
  replaceTextMatches(editor, findTextMatches(graph, 'cat'), 'dog', 'Replace all')
  await Promise.resolve()
  expect(copy.text).toBe('dog')
  expect(copy.boundVariables).not.toHaveProperty('text')
})

test('returning to the current result supersedes a pending switch to another page', async () => {
  const editor = createEditor()
  const { graph, state } = editor
  const front = graph.createNode('TEXT', state.currentPageId, { text: 'cat' })
  graph.createNode('TEXT', graph.addPage('Back').id, { text: 'cat' })
  const matches = findTextMatches(graph, 'cat')
  const next = focusTextMatch(editor, matches[1]!)
  await focusTextMatch(editor, matches[0]!)
  await next
  expect(state.currentPageId).toBe(front.parentId)
  expect(state.selectedIds).toEqual(new Set([front.id]))
})
