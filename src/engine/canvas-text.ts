import type { Plugin } from 'vite'

// OpenPencil 0.18 creates and focuses its private textarea synchronously, with no
// hook between them. Remove this transform when the engine accepts a label.
export const canvasTextLabel: Plugin = {
  name: 'design-canvas-text-label',
  config: () => ({ optimizeDeps: { exclude: ['@open-pencil/vue'] } }),
  transform(code, id) {
    if (!id.endsWith('/@open-pencil/vue/dist/canvas/text-edit/textarea.js')) return
    const focus = 'el.focus();'
    if (!code.includes(focus)) this.error('OpenPencil canvas text focus changed. Check the accessible label.')
    return code.replace(focus, `
      el.removeAttribute("aria-hidden");
      el.setAttribute("aria-label", store.graph.getNode(id)?.name || "Editing text");
      ${focus}`)
  },
}
