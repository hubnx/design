import { JOBS, type Job } from '../jobs.ts'
import { appLine } from './app-content.ts'
import { pictureCard, type Template } from './job-content.ts'
import { pageHead } from './seo.ts'

export function startContent(html: string, listTemplates: (job?: Job['slug']) => Template[]) {
  const count = listTemplates().length
  const description = 'Make posts, thumbnails, flyers, posters, banners, invitations, logos and slides in your browser. '
    + `${count} templates, every download free, no account, no watermark.`
  return html
    .replace('<!--template-count-->', String(count))
    .replace('<!--start-head-->', () => pageHead('/', 'Free design app, no sign-up · hubnx Design', description))
    .replace('<!--app-line-->', () => appLine())
    .replace('<!--jobs-->', () => JOBS.map((job) => pictureCard(
      job.path, listTemplates(job.slug)[0]!, { title: job.title, width: job.defaultWidth, height: job.defaultHeight },
    )).join('\n'))
}
