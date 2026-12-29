import { editorCommandMetadata, formatShortcutKeys, isShortcut, type EditorCommandId } from '@open-pencil/vue/editor/commands'
import { here } from '../place.ts'

export type ShortcutRow = { label: string; keys: string[][] }
export type ShortcutGroup = { title: string; rows: ShortcutRow[] }
type Platform = Parameters<typeof editorCommandMetadata>[1]

type Command = [id: EditorCommandId, label: string]
const edit: Command[] = [
  ['edit.undo', 'Undo'],
  ['edit.redo', 'Redo'],
  ['selection.selectAll', 'Select all'],
  ['selection.duplicate', 'Duplicate'],
  ['selection.delete', 'Delete'],
  ['selection.bringForward', 'Bring forward'],
  ['selection.sendBackward', 'Send backward'],
  ['selection.bringToFront', 'Bring to front'],
  ['selection.sendToBack', 'Send to back'],
  ['selection.toggleLock', 'Lock or unlock'],
  ['selection.toggleVisibility', 'Hide or show'],
]
const view: Command[] = [
  ['view.zoomFit', 'Fit the whole design'],
  ['view.zoom100', 'Zoom to 100%'],
  ['view.zoomSelection', 'Zoom to selection'],
]

// These bindings live outside the command registry.
const save = 'Mod+S' // src/storage/FileControls.vue
const download = 'Mod+Shift+E' // src/editor/EditorCanvas.vue
const pan = 'Space' // OpenPencil keyboard/space-hand.js
// OpenPencil keyboard/nudge.js accepts any direction. Only the Shift cap varies by platform.
const arrow = 'Arrow key'
const largeMove = 'Shift+ArrowUp'
const forwardDelete = 'Delete' // OpenPencil keyboard/shortcuts.js binds this separately from Backspace.

export function shortcutGroups(platform?: Platform): ShortcutGroup[] {
  function commands(entries: Command[]): ShortcutRow[] {
    const rows: ShortcutRow[] = []
    for (const [id, label] of entries) {
      const { shortcut } = editorCommandMetadata(id, platform)
      if (!shortcut) continue
      const keys = [formatShortcutKeys(shortcut, platform)]
      if (id === 'selection.delete') {
        // Use the spelled-out key name so Mac users needn't distinguish ⌦ from ⌫.
        keys.push(isShortcut(forwardDelete) ? formatShortcutKeys(forwardDelete, 'windows') : [forwardDelete])
      }
      rows.push({ label, keys })
    }
    return rows
  }

  const [shift] = formatShortcutKeys(largeMove, platform)
  return [
    { title: 'Edit', rows: commands(edit) },
    { title: 'View', rows: [
      ...commands(view),
      { label: 'Pan (hold and drag)', keys: [[pan]] },
      { label: 'Move the selection', keys: [[arrow]] },
      { label: 'Move it by 10 px', keys: [[shift!, arrow]] },
    ] },
    { title: 'File', rows: [
      { label: `Save ${here}`, keys: [formatShortcutKeys(save, platform)] },
      { label: 'Download', keys: [formatShortcutKeys(download, platform)] },
    ] },
  ]
}
