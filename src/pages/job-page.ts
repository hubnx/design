import { getJob } from '../jobs.ts'
import './shell.css'

const slug = document.querySelector<HTMLMetaElement>('meta[name="design-job"]')!.content
const job = getJob(slug)
if (!job) throw new Error(`Unknown design job: ${slug}`)

document.title = `${job.title} · hubnx Design`
document.querySelector('h1')!.textContent = job.title
const link = document.querySelector<HTMLAnchorElement>('main a')!
link.href = `/editor/?job=${job.slug}`
link.textContent = 'Open editor'
