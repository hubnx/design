import { escapeHtml } from '@hubnx/web-parts/html'
import { platformSizes, type PlatformId, type PlatformSize } from '@hubnx/web-parts/platform-sizes'
import type { Job } from '../jobs.ts'

// vite.config.ts names the same address for the licences page.
export const SITE_URL = 'https://design.hubnx.com'

export function shareTags(job: Job, title: string, description: string): string {
  const url = escapeHtml(SITE_URL + job.path)
  return `<link rel="canonical" href="${url}">
    <meta property="og:type" content="${escapeHtml('website')}">
    <meta property="og:site_name" content="${escapeHtml('hubnx Design')}">
    <meta property="og:title" content="${escapeHtml(title)}">
    <meta property="og:description" content="${escapeHtml(description)}">
    <meta property="og:url" content="${url}">
    <meta name="twitter:card" content="${escapeHtml('summary')}">`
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
  const keepClear = covered.length ? `Safe area ${safe.width} × ${safe.height} px` : 'Whole picture shown'
  const host = new URL(source.url).hostname
  return `<tr>
    <td>${platformNames[platform]} ${escapeHtml(name)}</td>
    <td>${width} × ${height} px${shape === 'circle' ? ', shown as a circle' : ''}</td>
    <td>${keepClear}</td>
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
      <caption>Sizes are width × height. Keep text and logos inside the safe area.</caption>
      <thead>
        <tr>
          <th scope="col">Where</th>
          <th scope="col">Size</th>
          <th scope="col">Keep clear</th>
          <th scope="col">Largest file</th>
          <th scope="col">Source</th>
        </tr>
      </thead>
      <tbody>${sizes.map(sizeRow).join('\n')}</tbody>
    </table>
  </section>`
}
