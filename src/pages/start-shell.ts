import { getJob, JOBS, type Job } from '../jobs.ts'
import { CANNOT_OPEN_FILE, classifyOpenFile, OPEN_FILE_ACCEPT } from '../open-formats.ts'
import { createPendingFileStore } from '../pending-file.ts'
import { isPixelSize } from '../size.ts'
import { createBrowserStore, type DesignMeta } from '../storage/browser-store.ts'
import './shell.css'

declare const __JOB_ICONS__: Record<Job['slug'], string>

function createCard(href: string, title: string, detail: string, icon = '') {
  const link = document.createElement('a')
  link.href = href
  link.className = 'design-card'
  link.innerHTML = icon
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

const jobIcons = __JOB_ICONS__
const jobs = document.querySelector('main.start nav[aria-label="Design jobs"]')!
for (const job of JOBS) {
  jobs.append(createCard(job.path, job.title, `${job.defaultWidth} × ${job.defaultHeight} px`,
    `<svg aria-hidden="true" viewBox="0 0 24 24">${jobIcons[job.slug]}</svg>`))
}

function validate(input: HTMLInputElement) {
  const value = input.valueAsNumber
  const valid = isPixelSize(value)
  input.ariaInvalid = String(!valid)
  setAlert(document.getElementById(input.getAttribute('aria-describedby')!)!, valid ? '' : value > Number.MAX_SAFE_INTEGER
    ? `Enter a whole number up to ${Number.MAX_SAFE_INTEGER} px.`
    : 'Enter a whole number of at least 1 px.')
  return valid
}

const form = document.querySelector<HTMLFormElement>('main.start form')!
const fields = [...form.querySelectorAll('input')]
for (const field of fields) {
  field.addEventListener('input', () => {
    if (field.ariaInvalid === 'true') validate(field)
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

/** Fails once storage has taken 30 seconds, so that “Opening…” can’t stay for good. */
async function inTime(storing: Promise<void>) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Storage didn’t answer.')), 30_000) })
  try { await Promise.race([storing, late]) } finally { clearTimeout(timer) }
}

async function openInEditor(file: File | undefined) {
  if (!file) return
  setAlert(openError, '')
  const earlier = coming
  // The editor of the one before may be loading, and mustn't open now.
  if (earlier) window.stop()
  if (!classifyOpenFile(file)) {
    console.error('design.start.unsupported_file', file.name, file.type)
    setComing('')
    letGo(earlier)
    setAlert(openError, CANNOT_OPEN_FILE)
    return
  }
  const key = crypto.randomUUID()
  setComing(key)
  try {
    await inTime(pendingFiles.put(key, file))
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
    setAlert(openError, 'Couldn’t open that file in this browser. Check browser storage settings and try again.')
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
  event.dataTransfer!.dropEffect = 'copy'
  dropZone.dataset.dragOver = 'true'
})
window.addEventListener('dragleave', event => { if (!event.relatedTarget) delete dropZone.dataset.dragOver })
window.addEventListener('drop', event => {
  delete dropZone.dataset.dragOver
  if (!holdsFiles(event)) return
  event.preventDefault()
  void openInEditor(event.dataTransfer!.files[0])
})
window.addEventListener('paste', event => {
  const file = event.clipboardData?.files[0]
  // Spreadsheet cells carry a picture of themselves too. In a size field, their text is what's wanted.
  if (!file || (event.target as Partial<Element>).tagName === 'INPUT') return
  event.preventDefault()
  void openInEditor(file)
})

const designs = createBrowserStore()
let recent: HTMLElement | undefined
async function showRecent() {
  let saved: DesignMeta[] = []
  try { saved = await designs.list() } catch (error) { console.error('design.start.recent_failed', error) }
  recent?.remove()
  recent = undefined
  if (!saved.length) return
  const heading = document.createElement('h2')
  heading.textContent = 'Recent'
  const list = document.createElement('nav')
  list.className = 'card-grid'
  list.ariaLabel = 'Recent designs'
  const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
  list.append(...saved.map(({ id, name, job, updatedAt }) => createCard(
    `/editor/?doc=${encodeURIComponent(id)}`, name, [job && getJob(job)?.title, day.format(updatedAt)].filter(Boolean).join(' · '),
  )))
  recent = document.createElement('section')
  recent.className = 'recent'
  recent.append(heading, list)
  document.querySelector('main.start')!.append(recent)
}

function refresh() {
  void showRecent()
  // A file whose editor never loaded goes after a day, also if no other file is ever opened.
  void pendingFiles.clean().catch((error: unknown) => console.error('design.start.clean_failed', error))
}
refresh()

// Back can bring this page as it was left, days ago too.
window.addEventListener('pageshow', event => {
  if (!event.persisted) return
  setComing('')
  refresh()
})
