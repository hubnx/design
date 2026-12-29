// @vitest-environment vue-client
import { h, nextTick } from 'vue'
import { expect, onTestFinished, test } from 'vitest'
import { mountComponent, textContent } from '../../tests/helpers/mount-component.ts'
import { createDesignEditor, provideEditor } from '../engine/index.ts'
import ZoomControl from './ZoomControl.vue'

test('the control follows the real editor through zoom, clamping and reset', async () => {
  const { editor } = createDesignEditor()
  const { app, root } = mountComponent({
    setup() {
      provideEditor(editor)
      return () => h(ZoomControl)
    },
  })
  onTestFinished(() => {
    app.unmount()
    editor.dispose()
  })

  editor.zoomToLevel(2)
  expect(editor.state.zoom).toBe(2)
  await nextTick()
  expect(textContent(root)).toContain('200%')
  editor.zoomToLevel(1000)
  expect(editor.state.zoom).toBe(256)
  await nextTick()
  expect(textContent(root)).toContain('25600%')
  editor.zoomTo100()
  expect(editor.state.zoom).toBe(1)
  await nextTick()
  expect(textContent(root)).toContain('100%')
})
