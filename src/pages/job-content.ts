import { escapeHtml } from '@hubnx/web-parts/html'
import type { Job } from '../jobs.ts'
import type { listTemplates } from '../templates/catalogue.ts'
import { thumbnailUrl } from '../templates/paths.ts'
import { shareTags, sizesSection } from './seo.ts'

type Template = Omit<ReturnType<typeof listTemplates>[number], 'loadSource'>

const steps: Record<Job['slug'], [string, string, string]> = {
  'instagram-post': [
    'Pick a square layout with room for one message.',
    'Replace the headline with the news and leave the longer story for your caption.',
    'Download a PNG and add it to your Instagram feed.',
  ],
  'youtube-thumbnail': [
    'Keep the bottom right clear for the video duration.',
    'Change the headline to a few words you can read at phone size.',
    'Download a JPG and upload it as your video thumbnail in YouTube Studio.',
  ],
  flyer: [
    'Choose a layout that puts the date and venue together.',
    'Edit the event name and add a street address so people can find you.',
    'Download a PDF and print one copy to check the small text.',
  ],
  poster: [
    'Choose a headline you can read from across the room.',
    'Replace the title and put the time and place on a separate line.',
    'Download a PDF to print at poster size.',
  ],
  banner: [
    'Match the template dimensions to the space on your site or profile.',
    'Edit the headline and keep key words near the centre so they survive a narrow crop.',
    'Download a WebP for your site or a JPG for your profile.',
  ],
  invitation: [
    'Give guests the date, start time and full address.',
    'Replace the sample names and add an RSVP deadline and contact.',
    'Download a PNG to send in a message or a PDF for printed invitations.',
  ],
  logo: [
    'Try a monogram for initials or a wordmark for a short name.',
    'Type your business name and check that you can read it at icon size.',
    'Download an SVG so the logo stays sharp at different sizes.',
  ],
  slide: [
    'Give each slide one point that your audience should remember.',
    'Rewrite the title as that point and add a number or quote to support it.',
    'Download a PNG and insert it into your presentation.',
  ],
}

function templateCard({ id, title, width, height }: Template, index: number) {
  const loading = index >= 6 ? ' loading="lazy"' : ''
  return `<a class="design-card" href="/editor/?${new URLSearchParams({ template: id })}">
    <img src="${escapeHtml(thumbnailUrl(id))}" alt="" width="${width}" height="${height}"${loading} />
    <span>${escapeHtml(title)}</span>
    <small>${width} × ${height} px</small>
  </a>`
}

export function jobContent(html: string, job: Job, templates: Template[]) {
  const intentText = `${job.title} maker`
  const title = `${intentText} · hubnx Design`
  const description = `${intentText} with editable templates and a blank canvas. ${steps[job.slug][2]}`
  const intent = escapeHtml(intentText)
  const [tip, edit, finish] = steps[job.slug].map(escapeHtml)
  return html.replace('<!--job-head-->', () => `<title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    ${shareTags(job, title, description)}`)
    .replace('<!--job-content-->', () => `
      <h1>${intent}</h1>
      <a class="design-card blank" href="/editor/?${new URLSearchParams({ job: job.slug })}">
        <span>Start blank</span>
        <small>${job.defaultWidth} × ${job.defaultHeight} px</small>
      </a>
      <section class="card-grid">
        <h2>Templates</h2>
        ${templates.map(templateCard).join('\n')}
      </section>
      <section class="how-to">
        <h2>How it works</h2>
        <ol>
          <li>${tip}</li>
          <li>${edit}</li>
          <li>${finish}</li>
        </ol>
      </section>
      ${sizesSection(job)}`)
}
