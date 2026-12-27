import { JOBS, getJob, type Job } from '../jobs.ts'

const legacy = new Map<string, Job['slug']>([
  ['bake-sale-flyer', 'flyer'],
  ['webinar-post', 'instagram-post'],
  ['video-thumbnail', 'youtube-thumbnail'],
])

// Keep the same id when a flat flyer-bake-sale.jsx moves to flyer/bake-sale.jsx.
export function templatePath(file: string) {
  const path = file.replaceAll('\\', '/').replace(/\.jsx$/, '')
  const original = legacy.get(path)
  if (original) return { job: original, id: `${original}/${path}` }
  const job = path.includes('/')
    ? getJob(path.split('/')[0]!)?.slug
    : JOBS.find(({ slug }) => path.startsWith(slug + '-'))?.slug
  if (!job) throw new Error(`Unknown template job for ${file}`)
  const slug = path.slice(job.length + 1)
  return { job, id: `${job}/${slug}` }
}

export const thumbnailUrl = (id: string) => `/thumbnails/${id}.webp`

/** A photo that templates/pictures.json puts in a template; licenses/pictures.json credits it. */
export const pictureUrl = (name: string) => `/pictures/${name}.jpg`

/** What a link to a page shows when it is shared, drawn by scripts/render-site-pictures.ts. */
export const sharePictureUrl = (path: string) => `/share/${path.slice(1, -1) || 'start'}.jpg`
