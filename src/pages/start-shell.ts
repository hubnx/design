import { getJob } from '../jobs.ts'
import { CANNOT_OPEN_FILE, classifyOpenFile, importSizeError, OPEN_FILE_ACCEPT } from '../open-formats.ts'
import { createPendingFileStore, FileNotRead } from '../pending-file.ts'
import { startStageError } from '../place.ts'
import { isPixelSize, MAX_PAGE_PIXELS } from '../size.ts'
import { RECENT_PAGE_SIZE, UpgradeBlocked, type DesignMeta, type RecentKey } from '../storage/browser-store.ts'
import { createDesignStore } from '../storage/design-store.ts'
import { feedbackOpen } from './feedback.ts'
import './shell.css'

function createCard(href: string, title: string, detail: string) {
  const link = document.createElement('a')
  link.href = href
  link.className = 'design-card'
  const name = document.createElement('span')
  name.textContent = title
  const small = document.createElement('small')
  small.textContent = detail
  link.append(name, small)
  return link
}

function setAlert(alert: HTMLElement, message: string) {
  if (alert.textContent?.trim() === message) return
  alert.innerHTML = message && `
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01" stroke-linecap="round"/>
    </svg>${message}`
}

const form = document.querySelector<HTMLFormElement>('main.start form')!
const fields = [...form.querySelectorAll('input')]

/** What is wrong with a field’s number. A page too large as a whole is said at the second field. */
function problem(input: HTMLInputElement) {
  if (!isPixelSize(input.valueAsNumber)) return 'Enter a whole number of at least 1 px.'
  const pixels = fields.reduce((product, field) => product * field.valueAsNumber, 1)
  if (input !== fields.at(-1) || !(pixels > MAX_PAGE_PIXELS)) return ''
  const side = Math.sqrt(MAX_PAGE_PIXELS)
  return `That page is too large to download. It can have as many pixels as ${side} × ${side} px.`
}

function validate(input: HTMLInputElement) {
  const message = problem(input)
  input.ariaInvalid = String(Boolean(message))
  setAlert(document.getElementById(input.getAttribute('aria-describedby')!)!, message)
  return !message
}

for (const field of fields) {
  // A smaller width also mends what is said at the height.
  field.addEventListener('input', () => {
    for (const each of fields) if (each.ariaInvalid === 'true') validate(each)
  })
}
form.addEventListener('submit', (event) => {
  const invalid = fields.filter((field) => !validate(field))
  if (invalid.length) {
    event.preventDefault()
    invalid[0].focus()
  }
})

const dropZone = document.querySelector<HTMLElement>('main.start .drop-zone')!
const picker = dropZone.querySelector('input')!
const openStatus = document.getElementById('open-status')!
const openError = document.getElementById('open-error')!
const pendingFiles = createPendingFileStore()

// The newest file is the one that opens, whether the one before it is still being stored, its editor is slow to load,
// or the person stopped it.
let coming = ''
function setComing(key: string) {
  coming = key
  openStatus.textContent = key && 'Opening…'
}

/** Removes stored files that no editor is to take. */
function letGo(...keys: string[]) {
  for (const key of keys) {
    if (key) void pendingFiles.take(key).catch((error: unknown) => console.error('design.start.drop_failed', error))
  }
}

async function openInEditor(file: File | undefined) {
  if (!file) return
  setAlert(openError, '')
  const earlier = coming
  // The editor of the one before may be loading, and mustn't open now.
  if (earlier) window.stop()
  const warning = classifyOpenFile(file) ? importSizeError(file.size)?.message : CANNOT_OPEN_FILE
  if (warning) {
    console.error('design.start.unsupported_file')
    setComing('')
    letGo(earlier)
    setAlert(openError, warning)
    return
  }
  const key = crypto.randomUUID()
  setComing(key)
  try {
    await pendingFiles.put(key, file)
    // Feedback may have opened while the file was being stored.
    if (coming === key && feedbackOpen()) setComing('')
    if (coming === key) {
      window.location.assign(`/editor/?import=${key}`)
      // Still here by then: the person stopped it, or it takes long enough that the browser says so itself.
      setTimeout(() => { if (coming === key) openStatus.textContent = '' }, 10_000)
    }
    // One overtaken while it was being stored also clears the one it had replaced.
    letGo(earlier, coming === key ? '' : key)
  } catch (error) {
    console.error('design.start.stage_failed', error)
    // This one too, should storage take it after all.
    letGo(earlier, key)
    if (coming !== key) return
    setComing('')
    setAlert(openError, error instanceof FileNotRead
      ? 'Couldn’t read that file. If it’s kept online, download it to this device first, then try again.'
      : import.meta.env.PHONE ? 'Couldn’t open that file. Check the space on this device and try again.' : startStageError)
  }
}

picker.accept = OPEN_FILE_ACCEPT
dropZone.querySelector('button')!.addEventListener('click', () => picker.click())
picker.addEventListener('change', () => {
  const file = picker.files?.[0]
  picker.value = ''
  void openInEditor(file)
})
const holdsFiles = ({ dataTransfer }: DragEvent) => dataTransfer?.types.includes('Files')
window.addEventListener('dragover', event => {
  if (!holdsFiles(event)) return
  event.preventDefault()
  if (feedbackOpen()) {
    delete dropZone.dataset.dragOver
    event.dataTransfer!.dropEffect = 'none'
    return
  }
  event.dataTransfer!.dropEffect = 'copy'
  dropZone.dataset.dragOver = 'true'
})
window.addEventListener('dragleave', event => { if (!event.relatedTarget) delete dropZone.dataset.dragOver })
window.addEventListener('drop', event => {
  delete dropZone.dataset.dragOver
  if (!holdsFiles(event)) return
  event.preventDefault()
  if (feedbackOpen()) return
  void openInEditor(event.dataTransfer!.files[0])
})
window.addEventListener('paste', event => {
  const file = event.clipboardData?.files[0]
  // Spreadsheet cells carry a picture of themselves too. In a size field, their text is what's wanted.
  if (!file || feedbackOpen() || (event.target as Partial<Element>).tagName === 'INPUT') return
  event.preventDefault()
  void openInEditor(file)
})

const designs = createDesignStore()
const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const recent = Object.assign(document.createElement('section'), { id: 'recent-designs' })
// A report's picture leaves the designs out.
recent.dataset.private = ''
const heading = document.createElement('h2')
heading.textContent = 'Recent'
const controls = Object.assign(document.createElement('div'), { className: 'open-row' })
const label = Object.assign(document.createElement('label'), { textContent: 'Search recent designs' })
const search = Object.assign(document.createElement('input'), { type: 'search', autocomplete: 'off' })
label.append(search)
const range = Object.assign(document.createElement('p'), { ariaLive: 'polite', className: 'muted' })
const error = Object.assign(document.createElement('div'), { role: 'alert' })
const list = Object.assign(document.createElement('nav'), { className: 'card-grid', ariaLabel: 'Recent designs' })
const loading = 'Loading designs…'
const progress = Object.assign(document.createElement('progress'), { ariaLabel: loading, hidden: true })
function button(textContent: string, action: () => void) {
  const control = Object.assign(document.createElement('button'), { textContent, className: 'button-secondary', hidden: true })
  control.addEventListener('click', action)
  return control
}

let request: AbortController
let boundaries: RecentKey[] = []
let requested: RecentKey[]
let nextKey: RecentKey
const previous = button('Previous', () => showRecent(boundaries.slice(0, -1)))
const next = button('Next', () => showRecent(boundaries.concat([nextKey])))
const clear = button('Clear search', clearSearch)
const retry = button('Retry', () => showThenMove(requested))
const cancel = button('Cancel', () => {
  if (cancel.hidden) return
  notice('Loading canceled.')
  request.abort()
})
controls.append(label, clear, previous, next)
recent.append(heading, controls, range, progress, error, cancel, retry, list)
document.querySelector('main.start .open-section')!.after(recent)
search.addEventListener('input', () => showRecent([]))
recent.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !cancel.hidden && event.target !== search) cancel.click()
})
search.addEventListener('keydown', event => {
  if (event.key === 'Escape') { event.preventDefault(); clearSearch() }
})
function clearSearch() {
  search.value = ''
  search.focus()
  void showRecent([])
}

async function showPreview(well: HTMLElement, { id, revision }: DesignMeta, signal: AbortSignal) {
  if (signal.aborted) return
  const missing = () => { well.textContent = 'No preview. Open and edit to refresh.' }
  try {
    const png = await designs.readPreview(id, revision, signal)
    if (signal.aborted) return
    if (!png) return missing()
    const image = Object.assign(document.createElement('img'), { alt: '', loading: 'lazy' })
    const url = URL.createObjectURL(new Blob([png], { type: 'image/png' }))
    const release = () => { URL.revokeObjectURL(url); image.remove() }
    signal.addEventListener('abort', release, { once: true })
    image.addEventListener('error', () => {
      if (signal.aborted) return
      signal.removeEventListener('abort', release)
      release()
      console.error('design.preview.decode_failed')
      missing()
    })
    image.src = url
    well.append(image)
  } catch {
    if (signal.aborted) return
    console.error('design.preview.read_failed')
    missing()
  }
}

function notice(message: string) {
  const restore = recent.contains(document.activeElement) && document.activeElement !== search && document.activeElement !== clear
  list.replaceChildren()
  recent.className = ''
  previous.hidden = next.hidden = true
  retry.hidden = false
  range.textContent = message
  if (restore) retry.focus()
}

async function showRecent(page: RecentKey[]) {
  request?.abort()
  request = new AbortController()
  const { signal } = request
  requested = page
  if (document.activeElement === search) previous.hidden = next.hidden = true
  const query = search.value
  clear.hidden = !query
  setAlert(error, '')
  if (document.activeElement === retry) search.focus()
  retry.hidden = true
  const working = setTimeout(() => { range.textContent = loading; cancel.hidden = false }, 300)
  const track = setTimeout(() => { progress.hidden = false }, 5_000)
  function done() {
    clearTimeout(working)
    clearTimeout(track)
    if (document.activeElement === cancel) search.focus()
    cancel.hidden = progress.hidden = true
  }
  signal.addEventListener('abort', done, { once: true })
  let saved: DesignMeta[]
  try {
    saved = await designs.list({ query, after: page.at(-1), signal })
  } catch (reason) {
    if (signal.aborted) return
    console.error('design.start.recent_failed')
    notice('')
    setAlert(error, reason instanceof UpgradeBlocked ? reason.message : 'Couldn’t read saved designs. Check storage and try again.')
    return
  } finally { if (!signal.aborted) done() }
  if (signal.aborted) return
  boundaries = page
  const start = page.length * RECENT_PAGE_SIZE
  const rows = saved.slice(0, RECENT_PAGE_SIZE)
  const focused = document.activeElement
  const href = list.contains(focused) ? (focused as HTMLAnchorElement).href : null
  list.replaceChildren()
  recent.className = rows.length ? 'recent' : ''
  range.textContent = rows.length ? `${start + 1}–${start + rows.length}`
    : query.trim() ? 'No matching designs. Clear search.' : 'No saved designs yet.'
  previous.hidden = !page.length
  next.hidden = saved.length <= RECENT_PAGE_SIZE
  const last = rows.at(-1)
  if (last) nextKey = [last.updatedAt, last.id]
  let restore: HTMLElement | null = null
  const visible = new Map<Element, DesignMeta>()
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || !visible.has(target)) continue
      observer.unobserve(target)
      void showPreview(target as HTMLElement, visible.get(target)!, signal)
      visible.delete(target)
    }
  })
  signal.addEventListener('abort', () => observer.disconnect(), { once: true })
  for (const row of rows) {
    const { id, name, job, updatedAt } = row
    const card = createCard(`/editor/?doc=${encodeURIComponent(id)}`, name,
      [job && getJob(job)?.title, day.format(updatedAt)].filter(Boolean).join(' · '))
    const well = Object.assign(document.createElement('div'), { className: 'preview-well muted' })
    card.prepend(well)
    list.append(card)
    visible.set(well, row)
    observer.observe(well)
    if (href === card.href) restore = card
  }
  if (href || focused === next || focused === previous) (restore ?? list.querySelector('a') ?? search).focus()
}

window.addEventListener('pagehide', () => request.abort())

/** What the phone app's first version kept is brought over after the list, which that would hold up, and not once the page is left. */
async function showThenMove(page: RecentKey[]) {
  await showRecent(page)
  if (!request.signal.aborted) await designs.move?.()
}

function refresh() {
  void showThenMove([])
  // A file whose editor never loaded goes after a day, also if no other file is ever opened.
  void pendingFiles.clean().catch(() => console.error('design.start.clean_failed'))
}
refresh()

// Back can bring this page as it was left, days ago too.
window.addEventListener('pageshow', event => {
  if (!event.persisted) return
  setComing('')
  refresh()
})
