import { getJob, type Job } from '../jobs.ts'
import { isPixelSize } from '../size.ts'

export type EditorLaunch =
  | { kind: 'blank'; size?: { width: number; height: number } }
  | { kind: 'job'; job: Job }
  | { kind: 'template'; template: string }
  | { kind: 'document'; id: string }
  | { kind: 'import'; key: string }

export function parseEditorLaunch(search = window.location.search): EditorLaunch {
  const params = new URLSearchParams(search)
  const id = params.get('doc')?.trim()
  if (id) return { kind: 'document', id }

  const template = params.get('template')?.trim()
  // Let the catalogue reject unknown ids so a broken template link shows an error.
  if (template) return { kind: 'template', template }

  const importKey = params.get('import')?.trim()
  if (importKey) return { kind: 'import', key: importKey }

  const job = getJob(params.get('job') ?? '')
  if (job) return { kind: 'job', job }

  const width = Number(params.get('w'))
  const height = Number(params.get('h'))
  if (isPixelSize(width) && isPixelSize(height)) {
    return { kind: 'blank', size: { width, height } }
  }
  return { kind: 'blank' }
}
