import { CANNOT_OPEN_FILE, classifyOpenFile, importSizeError, OPEN_FILE_ACCEPT } from '../open-formats.ts'
import { createPendingFileStore, FileNotRead } from '../pending-file.ts'
import { startStageError } from '../place.ts'
import { feedbackOpen } from './feedback.ts'

export function setAlert(alert: HTMLElement, message: string) {
  if (alert.textContent?.trim() === message) return
  alert.innerHTML = message && `
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01" stroke-linecap="round"/>
    </svg>${message}`
}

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
    if (key) void pendingFiles.take(key).catch(() => console.error('design.start.drop_failed'))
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
    console.error('design.start.stage_failed')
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

function cleanPendingFiles() {
  // A file whose editor never loaded goes after a day, also if no other file is ever opened.
  void pendingFiles.clean().catch(() => console.error('design.start.clean_failed'))
}
cleanPendingFiles()

// Back can bring this page as it was left, days ago too.
window.addEventListener('pageshow', event => {
  if (!event.persisted) return
  setComing('')
  cleanPendingFiles()
})
