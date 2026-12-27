import { expect, test, vi } from 'vitest'
import { editorCommandMetadata } from '@open-pencil/vue/editor/commands'
import { shortcutGroups } from './shortcuts.ts'

vi.mock(import('@open-pencil/vue/editor/commands'), { spy: true })

test('Edit follows the editor order and prints the keys for this platform', () => {
  const edit = shortcutGroups('mac')[0]!
  expect(edit.title).toBe('Edit')
  expect(edit.rows.map(row => row.label)).toEqual([
    'Undo', 'Redo', 'Select all', 'Duplicate', 'Delete', 'Bring forward', 'Send backward',
    'Bring to front', 'Send to back', 'Lock or unlock', 'Hide or show',
  ])
  expect(edit.rows[0]!.keys).toEqual([['⌘', 'Z']])
  expect(edit.rows[1]!.keys).toEqual([['⇧', '⌘', 'Z']])
  expect(edit.rows[4]!.keys).toEqual([['⌫'], ['Delete']])
  const windows = shortcutGroups('windows')[0]!
  expect(windows.rows[0]!.keys).toEqual([['Ctrl', 'Z']])
  expect(windows.rows[4]!.keys).toEqual([['Backspace'], ['Delete']])
})

test.each(['mac', 'windows', 'linux'] as const)('%s has three named groups with usable keys', platform => {
  const groups = shortcutGroups(platform)
  expect(groups.map(group => group.title)).toEqual(['Edit', 'View', 'File'])
  for (const group of groups) {
    expect(group.rows.length).toBeGreaterThanOrEqual(2)
    for (const row of group.rows) {
      expect(row.keys.length).toBeGreaterThan(0)
      for (const way of row.keys) expect(way.length).toBeGreaterThan(0)
    }
  }
})

test('View includes pan and both moves, and File explains where Save keeps the design', () => {
  const [, view, file] = shortcutGroups('windows')
  expect(view!.rows.map(row => row.label)).toEqual([
    'Fit the whole design', 'Zoom to 100%', 'Zoom to selection', 'Pan (hold and drag)', 'Move the selection', 'Move it by 10 px',
  ])
  expect(view!.rows.slice(3).map(row => row.keys)).toEqual([[['Space']], [['Arrow key']], [['Shift', 'Arrow key']]])
  expect(file!.rows).toEqual([
    { label: 'Save in this browser', keys: [['Ctrl', 'S']] },
    { label: 'Download', keys: [['Ctrl', 'Shift', 'E']] },
  ])
})

test('a change in the registry replaces a chord or removes the row when no key is bound', async () => {
  expect(shortcutGroups('mac')[0]!.rows.map(row => row.label)).toContain('Delete')
  const registry = await vi.importActual<typeof import('@open-pencil/vue/editor/commands')>('@open-pencil/vue/editor/commands')
  vi.mocked(editorCommandMetadata).withImplementation((id, platform) => {
    if (id === 'edit.undo') return { shortcut: 'Mod+U' }
    if (id === 'selection.delete') return {}
    return registry.editorCommandMetadata(id, platform)
  }, () => {
    const rows = shortcutGroups('mac')[0]!.rows
    expect(rows[0]!.keys).toEqual([['⌘', 'U']])
    expect(rows.map(row => row.label)).not.toContain('Delete')
  })
})
