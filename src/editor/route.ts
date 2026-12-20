import { getJob, type Job } from '../jobs.ts'

export type EditorLaunch =
  | { kind: 'blank'; size?: { width: number; height: number } }
  | { kind: 'job'; job: Job }
  | { kind: 'template'; template: string }
  | { kind: 'document'; id: string }

export function parseEditorLaunch(search = window.location.search): EditorLaunch {
  const params = new URLSearchParams(search)
  const id = params.get('doc')?.trim()
  if (id) return { kind: 'document', id }

  const template = params.get('template')?.trim()
  if (template) {
    const [slug, name, extra] = template.split('/')
    if (!getJob(slug) || !name || extra !== undefined) return { kind: 'blank' }
    return { kind: 'template', template }
  }

  const job = getJob(params.get('job') ?? '')
  if (job) return { kind: 'job', job }

  const width = Number(params.get('w'))
  const height = Number(params.get('h'))
  if (Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0) {
    return { kind: 'blank', size: { width, height } }
  }
  return { kind: 'blank' }
}
