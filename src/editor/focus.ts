// The keyboard's way between the canvas and the settings of what is selected there: Tab steps through the layers.
import type { Editor } from '../engine/index.ts'

export function focusCanvas(editor: Editor) {
  // While text is typed on the canvas, the engine reads the keys through a field of its own.
  const typing = editor.state.editingTextId && document.querySelector<HTMLElement>('[data-canvas-text-input]')
  void (typing || document.querySelector<HTMLElement>('.canvas-stage canvas'))?.focus()
}

export function focusSettings() {
  for (const region of ['.easy-selection-bar', '.easy-rail']) {
    const control = document.querySelector<HTMLElement>(`${region} :is(button, input:not([type="file"]), select):enabled`)
    if (control) return control.focus()
  }
}

export function switchFocus(editor: Editor) {
  const from = document.activeElement
  if (!from || from === document.body || from.matches('canvas, [data-canvas-text-input]')) focusSettings()
  else focusCanvas(editor)
}
