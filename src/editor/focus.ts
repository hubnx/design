// The keyboard's way between the canvas and the settings of what is selected there: Tab steps through the layers.
import type { Editor } from '../engine/index.ts'

/** Fields keep their own keys and clipboard, including the hidden field the canvas is typed through. */
export const inField = ({ target }: Pick<Event, 'target'>) => Boolean((target as Element | null)?.closest?.('input, textarea, select, [contenteditable]'))

export const isSaveShortcut = (event: KeyboardEvent) =>
  (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 's'

export function focusCanvas(editor: Editor) {
  // While text is typed on the canvas, the engine reads the keys through a field of its own.
  const typing = editor.state.editingTextId && document.querySelector<HTMLElement>('[data-canvas-text-input]')
  void (typing || document.querySelector<HTMLElement>('.canvas-stage canvas'))?.focus()
}

// Easy's bar or its tools, or Designer's Properties, or what opens it while it is folded.
const SETTINGS = [...['.easy-selection-bar', '.easy-rail', '#designer-properties .panel-body', '#right-panel']
  .map(region => `${region} :is(button, input:not([type="file"]), select):enabled`), '.properties-pin']

export function focusSettings() {
  for (const place of SETTINGS) {
    const control = document.querySelector<HTMLElement>(place)
    if (control) return control.focus()
  }
}

export function switchFocus(editor: Editor) {
  const from = document.activeElement
  if (!from || from === document.body || from.matches('canvas, [data-canvas-text-input]')) focusSettings()
  else focusCanvas(editor)
}

/**
 * A press on the canvas picks another layer before the browser tells the field being typed in that it is left, and what
 * was typed there would go to that layer. So the field is left first. The one the canvas types through stays.
 */
export function leaveField() {
  const field = document.activeElement as HTMLElement | null
  if (field?.matches('input, select, textarea:not([data-canvas-text-input])')) field.blur()
}
