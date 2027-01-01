import { escapeHtml } from '@hubnx/web-parts/html'
import { platformSizes, type PlatformSize } from '@hubnx/web-parts/platform-sizes'
import type { IndexHtmlTransformContext } from 'vite'
import type { Job } from '../jobs.ts'
import { platformNames } from '../platform-names.ts'
import { sharePictureUrl } from '../templates/paths.ts'

export const SITE_URL = 'https://design.hubnx.com'

const pages: Record<string, [title: string, description: string]> = {
  '/about/': ['About hubnx Design, a free design app',
    'hubnx Design is a free design app in your browser, made by Hub Nexus. No account, no watermark, and your designs stay on your device.'],
  '/privacy/': ['Privacy · hubnx Design',
    'What hubnx Design keeps on your device, what its site receives, and what it never sees: your designs are never uploaded.'],
  '/terms/': ['Terms · hubnx Design',
    'What you may do with hubnx Design, with its templates and with the designs you make.'],
  '/licenses/': ['Open-source licenses · hubnx Design',
    'The open-source code hubnx Design is built on, each with its license.'],
  '/open-figma-file/': ['Open a Figma file (.fig) free, no account · hubnx Design',
    'Open and edit a .fig file in your browser, free. No Figma account, nothing uploaded. Save it as .fig, SVG, PDF, PNG, JPG or WebP.'],
}

export function staticPageHead(file: string) {
  const path = file.replace(/index\.html$/, '')
  const entry = pages[path]
  return entry ? pageHead(path, ...entry, { url: sharePictureUrl('/'), width: 1200, height: 630 }) : ''
}

/** Check the generated head before the phone build removes the site's tags. The template shell gets its head later: each page made from it is checked then. */
export function checkPageHead(html: string, { path }: Pick<IndexHtmlTransformContext, 'path'>) {
  if (['/editor/index.html', '/feedback/index.html', '/404.html', '/template/index.html'].includes(path)) return
  const head = html.match(/<head>(.*?)<\/head>/s)?.[1] ?? ''
  if (!/<link rel="canonical" href="[^"]+">/.test(head) || !/<meta name="description" content="[^"]+">/.test(head)) {
    throw new Error(`design.page_without_head: ${path}`)
  }
}

/** What a search result and a shared link show of a page. */
export function pageHead(
  path: string, title: string, description: string,
  picture = { url: sharePictureUrl(path), width: 1200, height: 630 },
): string {
  // A long final tip can stay in the page without cutting it off halfway in the search result.
  const limit = 160
  const end = description.lastIndexOf('. ', limit - 1)
  if (description.length > limit && end >= 0) description = description.slice(0, end + 1)
  const url = escapeHtml(SITE_URL + path)
  const [name, words] = [title, description].map(escapeHtml)
  const app = path === '/' ? {
    '@context': 'https://schema.org', '@type': 'WebApplication', name: 'hubnx Design',
    description, url: SITE_URL + path, image: SITE_URL + picture.url,
    applicationCategory: 'DesignApplication', operatingSystem: 'Web browser, iOS, iPadOS, Android', isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
    publisher: { '@type': 'Organization', name: 'Hub Nexus', url: 'https://www.hubnx.com' },
  } : null
  return `<title>${name}</title>
    <meta name="description" content="${words}">
    <link rel="canonical" href="${url}">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="hubnx Design">
    <meta property="og:title" content="${name}">
    <meta property="og:description" content="${words}">
    <meta property="og:url" content="${url}">
    <meta property="og:image" content="${escapeHtml(SITE_URL + picture.url)}">
    <meta property="og:image:width" content="${picture.width}">
    <meta property="og:image:height" content="${picture.height}">
    <meta name="twitter:card" content="summary_large_image">${app ? `\n    <script type="application/ld+json">${JSON.stringify(app)}</script>` : ''}`
}

type SizeTable = { heading: string, includes: (size: PlatformSize) => boolean }

const tables: Partial<Record<Job['slug'], SizeTable>> = {
  'instagram-post': {
    heading: 'Instagram image sizes',
    includes: size => size.platform === 'instagram' && (size.kind === 'post' || size.kind === 'story'),
  },
  'youtube-thumbnail': {
    heading: 'YouTube thumbnail size',
    includes: size => size.kind === 'thumbnail',
  },
  banner: {
    heading: 'Banner and cover sizes',
    includes: size => size.kind === 'cover',
  },
  logo: {
    heading: 'Profile picture and logo sizes',
    includes: size => size.kind === 'profile',
  },
}

function sizeRow(size: PlatformSize) {
  const { platform, name, width, height, shape, safe, covered, maxBytes, source } = size
  // Each app covers other parts: a story's lower half, a video thumbnail's foot. A pixel's difference is a rounded edge.
  const centred = Math.abs(2 * safe.x + safe.width - width) < 2 && Math.abs(2 * safe.y + safe.height - height) < 2
  const place = centred ? 'in the middle' : safe.y ? `from ${safe.y} px down` : 'at the top'
  const inside = covered.length ? `<span>${safe.width} × ${safe.height} px</span> ${place}` : shape === 'circle' ? 'The circle' : 'All of it shows'
  const host = new URL(source.url).hostname
  return `<tr>
    <td>${platformNames[platform]} ${escapeHtml(name)}</td>
    <td><span>${width} × ${height} px</span>${shape === 'circle' ? ', shown as a circle' : ''}</td>
    <td>${inside}</td>
    <td>${maxBytes ? `${maxBytes / (1024 * 1024)} MB` : '–'}</td>
    <td>${escapeHtml(host)}, read ${escapeHtml(source.checked)}${source.official ? '' : ", not the platform's own page"}</td>
  </tr>`
}

export function sizesSection(job: Job): string {
  const table = tables[job.slug]
  if (!table) return ''
  const sizes = platformSizes.filter(size => !size.retired && table.includes(size))
  return `<section class="sizes">
    <h2>${table.heading}</h2>
    <table>
      <caption>Sizes are width × height. Words and logos outside the third column’s part can be cut off or covered.</caption>
      <thead>
        <tr>
          <th scope="col">Where</th>
          <th scope="col">Size</th>
          <th scope="col">Keep words inside</th>
          <th scope="col">Largest file</th>
          <th scope="col">Source</th>
        </tr>
      </thead>
      <tbody>${sizes.map(sizeRow).join('\n')}</tbody>
    </table>
  </section>`
}
