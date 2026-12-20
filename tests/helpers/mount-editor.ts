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
  return { createDesignEditor, provideEditor: vi.fn(), loadTemplateIntoGraph: load,
    useEditorKeyboard: vi.fn(), CanvasRoot, CanvasSurface: 'canvas-surface' }
})

// Vue can mount the shell without a browser. Keep just the canvas events and alert text.
type Element = { [key: string]: unknown }
export function mountEditor(search: string) {
  vi.stubGlobal('window', { location: { search } })
  const canvas: Element = {}
  // The renderer has no siblings to traverse. Both ends of a fragment use the same anchor.
  const anchor = {}
  let alert: Element | undefined
  const renderer = createRenderer<Element, Element>({
    createElement: (tag) => tag === 'canvas-root' ? canvas : {},
    patchProp(element, key, _, value) {
      if (key === 'role' && value === 'alert') alert = element
      element[key] = value
    },
    setElementText(element, text) { element.text = text },
    createText: () => anchor, createComment: () => ({}),
    setText() {}, insert() {}, remove() {},
    parentNode: () => ({}), nextSibling: () => null,
  })
  const app = renderer.createApp(EditorApp)
  app.mount({})
  onTestFinished(() => {
    app.unmount()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  return { failed: canvas.onFailed as (error: unknown) => void, ready: canvas.onReady as () => void, error: () => alert?.text }
}
