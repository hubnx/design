function job<Slug extends string>(slug: Slug, title: string, defaultWidth: number, defaultHeight: number) {
  return { slug, path: `/${slug}/`, title, defaultWidth, defaultHeight } as const
}

export const JOBS = [
  job('instagram-post', 'Instagram post', 1080, 1080),
  job('youtube-thumbnail', 'YouTube thumbnail', 1280, 720),
  job('flyer', 'Flyer', 816, 1056),
  job('poster', 'Poster', 1056, 1632),
  job('banner', 'Banner', 1440, 600),
  job('invitation', 'Invitation', 480, 672),
  job('logo', 'Logo', 512, 512),
  job('slide', 'Slide', 1920, 1080),
] as const

export type Job = typeof JOBS[number]

export const jobLabel = ({ title }: Pick<Job, 'title'>) =>
  /^(Instagram|YouTube) /.test(title) ? title : title.toLowerCase()

/** What people search for, and their page's heading. */
export const makerName = (job: Pick<Job, 'title'>) => `Free ${jobLabel(job)} maker`

export const getJob = (slug: string) => JOBS.find((job) => job.slug === slug)
