// @vitest-environment vue-client
import { createRenderer, nextTick } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import EditorApp from './EditorApp.vue'

const editor = vi.hoisted(() => ({ zoomToFit: vi.fn(), dispose: vi.fn() }))
const load = vi.hoisted(() => vi.fn())
vi.mock('../engine/index.ts', () => ({
  createDesignEditor: () => ({ editor, page: { id: 'page' }, graph: {} }),
  provideEditor: vi.fn(),
  loadTemplateIntoGraph: load,
  useEditorKeyboard: vi.fn(),
  CanvasRoot: 'canvas-root',
  CanvasSurface: 'canvas-surface',
}))

// Vue can mount the shell without a browser. Keep just the canvas events and alert text.
type Element = { [key: string]: unknown }
function mount(search: string) {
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
  return {
    ready: canvas.onReady as () => void,
    fail: canvas.onFailed as (error: Error) => void,
    error: () => alert?.text,
  }
}

test('a failed canvas start announces the cause in an alert', async () => {
  const { fail, error } = mount('')
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const cause = new Error('WebGL unavailable')
  fail(cause)
  await nextTick()
  expect(log).toHaveBeenCalledWith('canvas-init-failed', cause)
  expect(error()).toBe('The canvas couldn’t start. WebGL unavailable')
})

test.each([
  { id: 'flyer/bake-sale-flyer', renders: 1 },
  { id: 'flyer/missing', renders: 0, error: 'Template not found' },
  { id: 'flyer/bake-sale', renders: 1, error: 'Couldn’t open' },
])('opening $id waits for the canvas and fits only a successful render', async ({ id, renders, error }) => {
  vi.clearAllMocks()
  const { ready, error: message } = mount('?template=' + id)
  if (renders && error) {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    load.mockRejectedValueOnce(new Error('Bad JSX'))
  }
  expect(load).not.toHaveBeenCalled()
  ready()
  await vi.waitFor(() => {
    if (error) expect(message()).toContain(error)
    else expect(editor.zoomToFit).toHaveBeenCalledTimes(1)
  })
  expect(load).toHaveBeenCalledTimes(renders)
  if (error) expect(editor.zoomToFit).not.toHaveBeenCalled()
})
