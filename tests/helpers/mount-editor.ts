import { createRenderer } from 'vue'
import { onTestFinished, vi } from 'vitest'
import EditorApp from '../../src/editor/EditorApp.vue'

const createDesignEditor = vi.hoisted(() => vi.fn())
const load = vi.hoisted(() => vi.fn())
export { createDesignEditor, load }
vi.mock('../../src/engine/index.ts', async () => {
  const { defineComponent, h } = await import('vue')
  // Emit through Vue so the canvas listener's .once modifier runs too.
  const CanvasRoot = defineComponent({
    emits: ['ready', 'failed'],
    setup(_, { emit }) {
      return () => h('canvas-root', { onReady: () => emit('ready'), onFailed: (error: unknown) => emit('failed', error) })
    },
  })
  const { ref } = await import('vue')
  // The Easy controls read the same editor the shell created, and an empty selection.
  const useEditor = () => createDesignEditor.mock.results.at(-1)?.value.editor
  return { createDesignEditor, provideEditor: vi.fn(), loadTemplateIntoGraph: load, useEditor,
    useSelectionState: () => ({ selectedNode: ref(null), selectedCount: ref(0) }),
    downloadDimensions: () => ({ width: 1, height: 1 }),
    isRaster: () => false, openFigBytes: vi.fn(), serializeDocument: vi.fn(), hasOpenPath: () => false, keepOpenText: vi.fn(),
    useEditorKeyboard: vi.fn(), CanvasRoot, CanvasSurface: 'canvas-surface' }
})

// Vue can mount the shell without a browser. Keep the canvas events and a small tree, so the alert's text can be read.
type Element = { [key: string]: unknown }
export function mountEditor(search: string) {
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { search } }))
  const canvas: Element = { children: [] }
  let alert: Element | undefined
  const kids = (element: Element) => (element.children ??= []) as Element[]
  const text = (element?: Element): string =>
    element ? String(element.text ?? '') + kids(element).map(text).join('') : ''
  const renderer = createRenderer<Element, Element>({
    createElement: (tag) => tag === 'canvas-root' ? canvas
      : { addEventListener() {}, removeEventListener() {}, focus() {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) },
    patchProp(element, key, _, value) {
      if (key === 'role' && value === 'alert') alert = element
      element[key] = value
    },
    setElementText(element, value) { element.text = value },
    createText: (value) => ({ text: value }), createComment: () => ({}),
    setText(node, value) { node.text = value },
    insert(child, parent, anchor) {
      const list = kids(parent); const at = anchor ? list.indexOf(anchor) : -1
      if (at >= 0) list.splice(at, 0, child); else list.push(child)
      child.parent = parent
    },
    remove(child) { const list = child.parent ? kids(child.parent as Element) : []; list.splice(list.indexOf(child) >>> 0, 1) },
    parentNode: (node) => (node.parent as Element) ?? null,
    nextSibling(node) {
      const list = node.parent ? kids(node.parent as Element) : []
      return list[list.indexOf(node) + 1] ?? null
    },
  })
  const app = renderer.createApp(EditorApp)
  app.mount({})
  onTestFinished(() => {
    app.unmount()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  return { failed: canvas.onFailed as (error: unknown) => void, ready: canvas.onReady as () => void, error: () => text(alert) }
}
