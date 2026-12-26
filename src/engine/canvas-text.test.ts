// @vitest-environment vue-client
import { effectScope, ref } from 'vue'
import { expect, onTestFinished, test, vi } from 'vitest'
import { useTextEdit } from '@open-pencil/vue/canvas/text-edit'
import { createDesignEditor } from './index.ts'

test('the canvas input is accessible when the engine first calls focus', () => {
  const { editor, graph, page } = createDesignEditor()
  const title = graph.createNode('TEXT', page.id, { name: 'Headline' })
  const scope = effectScope()
  onTestFinished(() => { scope.stop(); editor.dispose(); vi.unstubAllGlobals() })
  const attributes = new Map<string, string>()
  const focus = vi.fn()
  const input = Object.assign(new EventTarget(), {
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    removeAttribute: (name: string) => attributes.delete(name),
    focus: () => focus(attributes.get('aria-hidden'), attributes.get('aria-label')),
    remove() {},
  })
  vi.stubGlobal('document', { createElement: () => input, body: { appendChild() {} } })
  scope.run(() => useTextEdit(ref(null), editor))
  editor.state.editingTextId = title.id
  expect(focus).toHaveBeenCalledWith(undefined, 'Headline')
})
