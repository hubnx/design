// The browser's copy, cut and paste, and files dropped on the page. The engine leaves them all to the app.
import { CannotAddFiles, createLayerClipboard, type Taken } from '../engine/clipboard.ts'
import type { Editor } from '../engine/index.ts'
import { classifyOpenFile } from '../open-formats.ts'

interface ClipboardOptions {
  /** Whether the design takes changes now: a dialog, or a design still loading, keeps it as it is. */
  enabled: () => boolean
  openDesign: (file: File) => void
  /** Says what went wrong; an empty message takes back the last one. */
  tell: (message: string) => void
}

/** Where the browser's own copying and pasting goes on: fields, and the hidden one the canvas is typed through. */
const inField = ({ target }: Event) => Boolean((target as Element | null)?.closest?.('input, textarea, select, [contenteditable]'))
const holds = ({ dataTransfer }: DragEvent, type: string) => Boolean(dataTransfer?.types.includes(type))
/** What the browser would leave the design to show, wherever it lands on this page: a file, or a link outside a field. */
const leadsAway = (event: DragEvent) => holds(event, 'Files') || !inField(event) && holds(event, 'text/uri-list')

export function installClipboard(editor: Editor, stage: Element, { enabled, openDesign, tell }: ClipboardOptions) {
  const layers = createLayerClipboard(editor)

  function leaves(event: Event) {
    const { editingTextId, penState, nodeEditState, pencilState } = editor.state
    return !enabled() || inField(event) || Boolean(editingTextId || penState || nodeEditState || pencilState)
  }
  /** Words picked on the page, in an alert for example, are what a person means to copy. Pasting goes to the design all the same: it is the only place on the page that takes it. */
  const hasPickedWords = () => window.getSelection?.()?.isCollapsed === false

  async function attempt(event: string, message: (error: unknown) => string, run: () => Promise<unknown>) {
    tell('')
    try { await run() } catch (error) {
      console.error(event, error)
      tell(message(error))
    }
  }

  /** The layers themselves, for other designs and Figma, take a moment. Until then, or where the browser refuses them, the mark pastes them here. */
  async function share({ text, whole }: Taken, cutting: boolean) {
    const blob = (type: string, content: string | Promise<string>) => Promise.resolve(content).then(part => new Blob([part], { type }))
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': blob('text/html', whole), 'text/plain': blob('text/plain', text) })])
    } catch (error) {
      console.warn('design.copy.only_here', error)
      // Once this tab is closed, what was cut would be nowhere.
      if (cutting) tell('Your browser let only this tab keep what you cut. Paste it here, or bring it back with Undo.')
    }
    await whole
  }

  function take(event: ClipboardEvent) {
    if (leaves(event) || hasPickedWords() || !event.clipboardData) return
    const cutting = event.type === 'cut'
    void attempt('design.copy_failed', () => cutting ? 'Couldn’t copy what you cut. Undo brings it back.' : 'Couldn’t copy that. Try again.', async () => {
      const taken = cutting ? layers.cut() : layers.copy()
      if (!taken) return
      event.preventDefault()
      event.clipboardData!.setData('text/html', taken.html)
      event.clipboardData!.setData('text/plain', taken.text)
      await share(taken, cutting)
    })
  }

  function paste(event: ClipboardEvent) {
    const data = event.clipboardData
    if (leaves(event) || !data) return
    event.preventDefault()
    // Read now: the browser empties it when the event ends.
    const brought = { html: data.getData('text/html'), text: data.getData('text/plain'), files: [...data.files] }
    void attempt('design.paste_failed', cannotAdd('Couldn’t paste that. Copy it again and retry.'), () => layers.paste(brought))
  }

  const cannotAdd = (otherwise: string) => (error: unknown) => {
    if (!(error instanceof CannotAddFiles)) return otherwise
    const names = error.names.slice(0, 3).map(name => `“${name}”`)
    if (error.names.length > 3) names.push(`${error.names.length - 3} more`)
    return `Couldn’t add ${new Intl.ListFormat('en').format(names)}. Add a PNG, JPG, WebP or SVG file.`
  }

  /** Safari and Chrome offer Copy, Cut and Paste in their menus only where a page says it takes them. */
  function offer(event: Event) {
    if (leaves(event) || event.type !== 'beforepaste' && (hasPickedWords() || !editor.state.selectedIds.size)) return
    event.preventDefault()
  }

  const onStage = ({ target }: Event) => stage.contains(target as Node | null)
  const canDrop = (event: DragEvent) => holds(event, 'Files') && enabled() && onStage(event)
  function dragOver(event: DragEvent) {
    if (!leadsAway(event)) return
    event.preventDefault()
    event.dataTransfer!.dropEffect = canDrop(event) ? 'copy' : 'none'
  }
  function drop(event: DragEvent) {
    if (!leadsAway(event)) return
    event.preventDefault()
    if (!canDrop(event)) return
    const files = [...event.dataTransfer!.files]
    const design = files.find(file => classifyOpenFile(file)?.kind === 'fig')
    if (design && files.length > 1) return tell(`Nothing was added or opened. Drop “${design.name}” on its own to open it.`)
    if (design) return openDesign(design)
    const { left, top } = (stage.querySelector('canvas') ?? stage).getBoundingClientRect()
    const point = editor.screenToCanvas(event.clientX - left, event.clientY - top)
    void attempt('design.drop_failed', cannotAdd('Couldn’t add that file. Try again.'), () => layers.addFiles(files, point))
  }

  const missing = editor.onEditorEvent('clipboard:images-missing', ({ missing }) =>
    tell(missing === 1 ? 'A picture didn’t come along. Add it here again.' : `${missing} pictures didn’t come along. Add them here again.`))
  const listeners = { copy: take, cut: take, paste, beforecopy: offer, beforecut: offer, beforepaste: offer, dragover: dragOver, drop }
  for (const [type, listener] of Object.entries(listeners)) window.addEventListener(type, listener as EventListener)
  return () => {
    missing()
    for (const [type, listener] of Object.entries(listeners)) window.removeEventListener(type, listener as EventListener)
  }
}
