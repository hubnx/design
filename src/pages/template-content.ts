import { escapeHtml } from '@hubnx/web-parts/html'
import { getJob, jobLabel } from '../jobs.ts'
import { PIXELS_PER_INCH } from '../size.ts'
import { templateLabel, templatePictureUrl, templateUrl } from '../templates/paths.ts'
import { appLine } from './app-content.ts'
import { editTemplateUrl, pictureCard, steps, type Template } from './job-content.ts'
import { pageHead, SITE_URL } from './seo.ts'

export function templateSitemap(templates: Template[]) {
  const urls = templates.map(({ id }) => `  <url><loc>${SITE_URL + templateUrl(id)}</loc><image:image><image:loc>${SITE_URL + templatePictureUrl(id)}</image:loc></image:image></url>`)
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.join('\n')}
</urlset>`
}

export function templateContent(
  html: string, template: Template, gallery: Template[], texts: string[], dimensions: { width: number, height: number },
) {
  const { id, width, height } = template
  const job = getJob(template.job)!
  const path = templateUrl(id)
  const picture = { url: templatePictureUrl(id), ...dimensions }
  const name = templateLabel(template)
  const label = /^(DIY|Discord|Etsy|Facebook|LinkedIn|Pinterest|Twitch|X|YouTube)\b/.test(name)
    ? name : name[0]!.toLowerCase() + name.slice(1)
  const heading = `Free ${label} template`
  const title = `${heading} · hubnx Design`
  const pixels = `${width} × ${height} px`
  const inches = ['flyer', 'poster', 'invitation'].includes(job.slug)
    ? `${width / PIXELS_PER_INCH} × ${height / PIXELS_PER_INCH} inches` : ''
  const paper = inches === '8.5 × 11 inches' ? ' (US Letter paper)' : ''
  const description = `${heading}, ${inches || pixels}. Change the words in your browser, then download it. No account, no watermark.`
  const crumbs = [['hubnx Design', '/'], [`${job.title} templates`, job.path]] as const
  const data = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'BreadcrumbList', itemListElement: crumbs.map(([name, url], index) =>
      ({ '@type': 'ListItem', position: index + 1, name, item: SITE_URL + url })) },
    { '@type': 'ImageObject', contentUrl: SITE_URL + picture.url, acquireLicensePage: SITE_URL + path,
      license: 'https://creativecommons.org/publicdomain/zero/1.0/', creditText: 'hubnx Design',
      creator: { '@type': 'Organization', name: 'Hub Nexus' } },
  ] }
  const words = texts.filter(text => /\p{L}/u.test(text)).slice(0, 8)
  const samples = words.length < 2 ? '' : `<section>
        <h2>What it says now</h2>
        <ul>${words.map(text => `<li>${escapeHtml(text)}</li>`).join('')}</ul>
        <p>These are sample words. Put yours in their place, and the layout makes room when they are longer.</p>
      </section>`
  const intro = 'Change the words, the colors and the pictures in your browser, then download it. No account, no watermark.'
  const firstStep = 'Press Edit this template. It opens in your browser, with nothing to install.'
  const [, edit, finish] = steps[job.slug]
  const index = gallery.indexOf(template)
  const more = Array.from({ length: 6 }, (_, i) => gallery[(index + i + 1) % gallery.length]!)
  return html.replace('<!--template-head-->', () => `${pageHead(path, title.length <= 60 ? title : heading, description, picture)}
    <script type="application/ld+json">${JSON.stringify(data)}</script>`)
    .replace('<!--template-content-->', () => `
      <nav aria-label="Breadcrumb">${crumbs.map(([name, url]) => `<a href="${url}">${escapeHtml(name)}</a>`).join(' ')}</nav>
      <h1>${escapeHtml(heading)}</h1>
      <p class="lede">${intro}</p>
      <a class="edit-template" href="${editTemplateUrl(id)}">
        <span>Edit this template</span>
        <img src="${picture.url}" width="${picture.width}" height="${picture.height}" alt="${escapeHtml(name)} template" fetchpriority="high">
      </a>
      ${samples}
      <section>
        <h2>How to use it</h2>
        <ol>
          <li>${firstStep}</li>
          <li>${escapeHtml(edit)}</li>
          <li>${escapeHtml(finish)}</li>
        </ol>
      </section>
      <section>
        <h2>Size and files</h2>
        <p>${pixels}.${inches ? ` The PDF comes out at ${inches}${paper}.` : ''}</p>
        <p>Download it as PNG, JPG, WebP, SVG, PDF or .fig.</p>
        <p>The template is free to use, also in what you sell. No credit needed.</p>
      </section>
      <section class="card-grid">
        <h2>More ${jobLabel(job)} templates</h2>
        ${more.map(other => pictureCard(templateUrl(other.id), other, other)).join('\n')}
      </section>
      <a class="all" href="${job.path}">All ${gallery.length} ${jobLabel(job)} templates</a>
      ${appLine()}`)
}
