// @vitest-environment vue-client
import { expect, onTestFinished, test, vi } from 'vitest'
import { click, findAll, mountComponent, textContent } from '../../tests/helpers/mount-component.ts'
import ShortcutsDialog from './ShortcutsDialog.vue'

const groups = [
  { title: 'Edit', rows: [
    { label: 'Undo', keys: [['Ctrl', 'Z']] },
    { label: 'Delete', keys: [['Backspace'], ['Delete']] },
  ] },
  { title: 'View', rows: [{ label: 'Zoom to selection', keys: [['Shift', '2']] }] },
]
vi.mock('../engine/index.ts', () => ({ shortcutGroups: () => groups }))

test('each group pairs its actions with key caps, with “or” between alternatives', async () => {
  const { app, root } = mountComponent(ShortcutsDialog)
  onTestFinished(() => app.unmount())
  const byTag = (tag: string) => findAll(root, node => node.tag === tag)
  const dialog = byTag('dialog')[0]!
  expect(dialog['aria-labelledby']).toBe('shortcuts-title')
  expect(byTag('h2')[0]!.id).toBe('shortcuts-title')
  expect(textContent(byTag('h2')[0])).toBe('Keyboard shortcuts')
  expect(byTag('h3').map(textContent)).toEqual(groups.map(group => group.title))
  expect(byTag('dl')).toHaveLength(groups.length)
  expect(byTag('dt').map(textContent)).toEqual(groups.flatMap(group => group.rows.map(row => row.label)))
  expect(byTag('dd').map(row => findAll(row, node => node.tag === 'kbd').map(textContent))).toEqual([
    ['Ctrl', 'Z'], ['Backspace', 'Delete'], ['Shift', '2'],
  ])
  expect(textContent(byTag('dd')[1])).toMatch(/Backspace\s*or\s*Delete/)
  dialog.close = vi.fn()
  await click(byTag('button').find(button => textContent(button) === 'Close')!)
  expect(dialog.close).toHaveBeenCalledOnce()
})

test('the dialog keeps keyboard and clipboard commands away from the canvas', () => {
  const { app, root } = mountComponent(ShortcutsDialog)
  onTestFinished(() => app.unmount())
  const dialog = findAll(root, node => node.tag === 'dialog')[0]!
  expect(dialog.role).toBe('dialog')
  for (const name of ['onCopy', 'onCut', 'onPaste']) {
    const event = new Event(name.slice(2).toLowerCase(), { bubbles: true })
    ;(dialog[name] as (event: Event) => void)(event)
    expect(event.cancelBubble).toBe(true)
  }
})
