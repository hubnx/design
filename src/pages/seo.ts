import { escapeHtml } from '@hubnx/web-parts/html'
import { platformSizes, type PlatformId, type PlatformSize } from '@hubnx/web-parts/platform-sizes'
import type { Job } from '../jobs.ts'
import { sharePictureUrl } from '../templates/paths.ts'

// vite.config.ts names the same address for the licences page.
export const SITE_URL = 'https://design.hubnx.com'

/** What a search result and a shared link show of a page. */
export function pageHead(path: string, title: string, description: string): string {
  const url = escapeHtml(SITE_URL + path)
  const [name, words] = [title, description].map(escapeHtml)
  return `<title>${name}</title>
    <meta name="description" content="${words}">
    <link rel="canonical" href="${url}">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="hubnx Design">
    <meta property="og:title" content="${name}">
    <meta property="og:description" content="${words}">
    <meta property="og:url" content="${url}">
    <meta property="og:image" content="${escapeHtml(SITE_URL + sharePictureUrl(path))}">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta name="twitter:card" content="summary_large_image">`
}

const platformNames: Record<PlatformId, string> = {
  instagram: 'Instagram', youtube: 'YouTube', x: 'X', linkedin: 'LinkedIn',
  facebook: 'Facebook', tiktok: 'TikTok', pinterest: 'Pinterest',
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
