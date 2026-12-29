// @vitest-environment vue-client
// Rule: FileControls renders the editable title, live save status/errors with Retry, Open and Save as file,
// and binds Ctrl/Cmd+S to saveNow(). ClearingNotice says once that a browser can clear what it saved.
import { createRenderer, nextTick, reactive, type Component } from 'vue'
import { afterEach, expect, test, vi } from 'vitest'
import type { AutosaveController, AutosaveState } from './autosave.ts'
import ClearingNotice from './ClearingNotice.vue'
import FileControls from './FileControls.vue'

type Node = { tag?: string; text?: string; children: Node[]; [key: string]: unknown }

function textContent(node: Node | undefined): string {
  if (!node) return ''
  return (node.text ?? '') + node.children.map(textContent).join('')
}

function findAll(root: Node, predicate: (node: Node) => boolean): Node[] {
  const out: Node[] = []
  if (predicate(root)) out.push(root)
  for (const child of root.children) out.push(...findAll(child, predicate))
  return out
}

function mountPart(part: Component, props: Record<string, unknown>) {
  const listeners = new Map<string, Set<EventListener>>()
  const win = {
    addEventListener(type: string, fn: EventListener) { (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(fn) },
    removeEventListener(type: string, fn: EventListener) { listeners.get(type)?.delete(fn) },
  }
  vi.stubGlobal('window', win)
  const root: Node = { tag: 'root', children: [] }
  const renderer = createRenderer<Node, Node>({
    createElement: (tag) => ({ tag, children: [], click: vi.fn(), blur: vi.fn() }),
    patchProp(el, key, _, val) { el[key] = val },
    setElementText(el, text) { el.text = text },
    createText: (text) => ({ text, children: [] }),
    createComment: () => ({ children: [] }),
    setText(node, text) { node.text = text },
    insert(child, parent, anchor) {
      const existing = parent.children.indexOf(child)
      if (existing >= 0) parent.children.splice(existing, 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index >= 0) parent.children.splice(index, 0, child)
      else parent.children.push(child)
      child.parent = parent
    },
    remove(child) {
      const parent = child.parent as Node | undefined
      if (!parent) return
      parent.children.splice(parent.children.indexOf(child), 1)
      child.parent = undefined
    },
    parentNode: (node) => (node?.parent as Node | null) ?? null,
    nextSibling(node) {
      const parent = node?.parent as Node | undefined
      if (!parent) return null
      return parent.children[parent.children.indexOf(node) + 1] ?? null
    },
  })
  const announce = vi.fn()
  const app = renderer.createApp(part, { ...props, onAnnounce: announce })
  app.mount(root)
  const fire = <T extends object>(type: string, event: T) => {
    for (const fn of listeners.get(type) ?? []) fn(event as unknown as Event)
    return event
  }
  return {
    app,
    announce,
    root,
    fire,
    keydown: (init: Partial<KeyboardEvent>) =>
      fire('keydown', { key: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault: vi.fn(), ...init }),
    keydownCount: () => listeners.get('keydown')?.size ?? 0,
  }
}

const mountControls = (storage: AutosaveController, canvasReady = true) => mountPart(FileControls, { storage, canvasReady })

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('FileControls edits the title, shows status and errors with Retry, opens/saves files and handles Ctrl/Cmd+S', async () => {
  const state = reactive<AutosaveState>({
    phase: 'ready', loadError: null, saveError: null, id: 'doc-1', title: 'Flyer', job: 'flyer', status: 'saved', notice: null, openError: null, exportErrors: [], persistent: null, filesSaved: 0,
  })
  const storage = {
    state,
    setTitle: vi.fn((next: string) => { state.title = next }),
    commitTitle: vi.fn(),
    saveNow: vi.fn(async () => {}),
    openFile: vi.fn(async () => true),
    saveAsFile: vi.fn(async () => true),
    retryExport: vi.fn(async () => true),
    dismissExport: vi.fn(() => { state.exportErrors = [] }),
    dismissNotice: vi.fn(() => { state.notice = null }),
  } as unknown as AutosaveController

  const { app, root, keydown, keydownCount } = mountControls(storage)

  // Title input, Saved status, Open and Save as file buttons.
  const input = findAll(root, (n) => n.tag === 'input' && n['aria-label'] === 'Design title')[0]!
  expect(input.value).toBe('Flyer')
  ;(input.onInput as (e: { target: { value: string } }) => void)({ target: { value: 'Spring Flyer' } })
  expect(storage.setTitle).toHaveBeenCalledWith('Spring Flyer')

  expect(textContent(root)).toContain('Saved in this browser')

  // Saving… and Unsaved changes states.
  state.status = 'saving'
  await nextTick()
  expect(textContent(root)).toContain('Saving…')

  state.status = 'unsaved'
  await nextTick()
  expect(textContent(root)).toContain('Unsaved changes')

  // Save error shows icon, words and Retry.
  state.status = 'error'
  state.saveError = 'Changes haven’t been saved in this browser.'
  state.exportErrors = [{ id: 7, message: 'Couldn’t save “Flyer” as a file. Try again.' }]
  await nextTick()
  const alerts = findAll(root, (n) => n.class === 'inline-error')
  expect(alerts).toHaveLength(2)
  expect(textContent(alerts[1])).toContain('Couldn’t save “Flyer” as a file. Try again.')
  const alert = alerts[0]!
  expect(textContent(alert)).toContain('Changes haven’t been saved in this browser.')
  expect(findAll(alert, (n) => n.tag === 'svg')).toHaveLength(1)
  const retry = findAll(alert, (n) => n.tag === 'button' && textContent(n) === 'Retry')[0]!
  ;(retry.onClick as () => void)()
  expect(storage.saveNow).toHaveBeenCalledTimes(1)
  const retryFile = findAll(alerts[1]!, (n) => n.tag === 'button' && textContent(n) === 'Retry')[0]!
  ;(retryFile.onClick as () => void)()
  expect(storage.retryExport).toHaveBeenCalledExactlyOnceWith(7)
  expect(storage.saveAsFile).not.toHaveBeenCalled()
  const dismissFile = findAll(alerts[1]!, (n) => n.tag === 'button' && textContent(n) === 'Dismiss')[0]!
  ;(dismissFile.onClick as () => void)()
  expect(storage.dismissExport).toHaveBeenCalledExactlyOnceWith(7)
  await nextTick()
  expect(findAll(root, (n) => n.class === 'inline-error')).toHaveLength(1)

  // Conflict notice shows words and Dismiss.
  state.notice = 'Saved as “Flyer (copy)” because another tab updated the original.'
  await nextTick()
  const dismiss = findAll(root, (n) => n.tag === 'button' && textContent(n) === 'Dismiss')[0]!
  ;(dismiss.onClick as () => void)()
  expect(storage.dismissNotice).toHaveBeenCalledTimes(1)

  // Save as file button.
  const saveAs = findAll(root, (n) => n.tag === 'button' && textContent(n) === 'Save as file')[0]!
  ;(saveAs.onClick as () => void)()
  expect(storage.saveAsFile).toHaveBeenCalledTimes(1)

  // Ctrl+S and Cmd+S prevent default and call saveNow().
  const ctrlS = keydown({ key: 's', ctrlKey: true })
  expect(ctrlS.preventDefault).toHaveBeenCalledTimes(1)
  const cmdS = keydown({ key: 'S', metaKey: true })
  expect(cmdS.preventDefault).toHaveBeenCalledTimes(1)
  expect(storage.saveNow).toHaveBeenCalledTimes(3)

  state.phase = 'loading'
  keydown({ key: 's', ctrlKey: true })
  expect(storage.saveNow).toHaveBeenCalledTimes(3)

  // Unmount removes keydown listener.
  app.unmount()
  expect(keydownCount()).toBe(0)
})

test('the words on saving have their place before the first change, and it stays one and the same', async () => {
  const state = reactive<AutosaveState>({
    phase: 'ready', loadError: null, saveError: null, id: null, title: 'Flyer', job: 'flyer', status: 'idle', notice: null, openError: null, exportErrors: [], persistent: null, filesSaved: 0,
  })
  const { app, root } = mountControls({ state } as AutosaveController)
  const place = () => findAll(root, (n) => n.tag === 'span' && String(n.class).split(' ').includes('save-status'))
  const [first] = place()
  expect([textContent(first), first!.title]).toEqual(['', undefined])
  for (const [status, whole, second] of [
    ['unsaved', 'Unsaved changes', ' changes'], ['saving', 'Saving…', ''], ['saved', 'Saved in this browser', ' in this browser'], ['error', '', ''],
  ] as const) {
    state.status = status
    await nextTick()
    expect(place()).toEqual([first])
    expect([textContent(first), first!.title]).toEqual([whole, whole || undefined])
    expect(textContent(findAll(first!, (n) => n.class === 'where')[0])).toBe(second)
  }
  app.unmount()
})

test.each([
  { phase: 'loading', canvasReady: true, enabled: [] },
  { phase: 'failed', canvasReady: true, enabled: ['file', 'Open'] },
  { phase: 'failed', canvasReady: false, enabled: [] },
  { phase: 'ready', canvasReady: true, enabled: ['Design title', 'file', 'Open', 'Save as file'] },
] as const)('$phase with the canvas ready $canvasReady offers $enabled', ({ phase, canvasReady, enabled }) => {
  const state = reactive<AutosaveState>({
    phase, loadError: null, saveError: null, id: null, title: 'Untitled', job: null, status: 'idle', notice: null, openError: null, exportErrors: [], persistent: null, filesSaved: 0,
  })
  const { app, root } = mountControls({ state } as AutosaveController, canvasReady)
  const controls = findAll(root, (n) => n.tag === 'button' || n.tag === 'input').filter((n) => !n.disabled)
  expect(controls.map((n) => n.type === 'file' ? 'file' : n['aria-label'] ?? textContent(n))).toEqual(enabled)
  expect(textContent(root).includes('Opening…')).toBe(phase === 'loading')
  app.unmount()
})

function mountNotice(persistent: boolean | null) {
  const state = reactive({ persistent, phase: 'ready', filesSaved: 0 })
  const saveAsFile = vi.fn()
  const { app, root, fire } = mountPart(ClearingNotice, { storage: { state, saveAsFile } })
  const press = async (label: string) => {
    ;(findAll(root, (n) => n.tag === 'button' && textContent(n) === label)[0]!.onClick as () => void)()
    await vi.waitFor(async () => { await nextTick() })
  }
  const button = (label: string) => findAll(root, (n) => n.tag === 'button' && textContent(n) === label)[0]!
  return { app, state, saveAsFile, press, button, fire, text: () => textContent(root) }
}

function stubLocalStorage() {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) } })
}

test('the first save says a browser can clear designs, unless this one promised to keep them', async () => {
  stubLocalStorage()
  const { app, state, text } = mountNotice(null)
  expect(text()).toBe('')
  state.persistent = false
  await nextTick()
  expect(text()).toContain('Safari after 7 days without a visit, a private window when it closes')
  state.persistent = true
  await nextTick()
  expect(text()).toBe('')
  app.unmount()
})

test('the notice stays until it is dismissed or a file is saved from anywhere, then never comes back', async () => {
  stubLocalStorage()
  const first = mountNotice(false)
  await first.press('Save as file')
  expect(first.saveAsFile).toHaveBeenCalledTimes(1)
  expect(first.text()).not.toBe('')
  first.state.filesSaved++
  await nextTick()
  expect(first.text()).toBe('')
  first.app.unmount()
  const later = mountNotice(false)
  expect(later.text()).toBe('')
  later.app.unmount()
})

test('a file saved before the notice shows doesn’t answer it, and it saves nothing while another design opens', async () => {
  stubLocalStorage()
  const { app, state, button, text } = mountNotice(null)
  state.filesSaved++
  await nextTick()
  state.persistent = false
  await nextTick()
  expect(text()).toContain('Keep a copy as a file')
  expect(button('Save as file').disabled).toBe(false)
  state.phase = 'loading'
  await nextTick()
  expect(button('Save as file').disabled).toBe(true)
  app.unmount()
})

test('an answer in one tab takes the notice away in the others', async () => {
  stubLocalStorage()
  const { app, fire, text } = mountNotice(false)
  localStorage.setItem('design.storage.clearing-told', 'yes')
  fire('storage', { key: 'another' })
  await nextTick()
  expect(text()).not.toBe('')
  fire('storage', { key: 'design.storage.clearing-told' })
  await nextTick()
  expect(text()).toBe('')
  app.unmount()
})

test('blocked browser settings still show the notice and let it go', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const refuse = () => { throw new Error('Blocked') }
  vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse })
  const { app, press, text } = mountNotice(false)
  expect(text()).not.toBe('')
  await press('Dismiss')
  expect(text()).toBe('')
  expect(error).toHaveBeenCalledTimes(2)
  app.unmount()
})

test('a failed export and later autosaves each announce only what changed', async () => {
  const state = reactive<AutosaveState>({
    phase: 'ready', loadError: null, saveError: null, id: 'doc-1', title: 'Flyer', job: 'flyer',
    status: 'saved', notice: null, openError: null, exportErrors: [],
  })
  const { app, announce } = mountControls({ state } as AutosaveController)
  const message = 'Couldn’t save “Flyer” as a file. Try again.'
  state.exportErrors.push({ id: 1, message })
  await nextTick()
  state.status = 'saving'
  await nextTick()
  state.status = 'saved'
  await nextTick()
  expect(announce.mock.calls).toEqual([[message], ['Saving…'], ['Saved']])
  app.unmount()
})
