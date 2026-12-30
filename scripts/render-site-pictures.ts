// Draws the icon files from public/favicon.svg, and what a link to each page shows when it is shared (public/share/).
// Run by hand after the icon, or the first templates of a gallery, change:
//   pnpm thumbnails && node scripts/render-site-pictures.ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import app from '../phone.config.ts'
import { renderIcon, renderSharePicture } from '../src/engine/node-pictures.ts'
import { JOBS, makerName } from '../src/jobs.ts'
import { OPENS_WITH } from '../src/templates/gallery.ts'
import { sharePictureUrl, thumbnailUrl } from '../src/templates/paths.ts'

const icon = readFileSync('public/favicon.svg', 'utf8')
export const ICONS = { 'apple-touch-icon.png': 180, 'icon-512.png': 512 }

if (import.meta.main) {
  for (const [file, size] of Object.entries(ICONS)) writeFileSync(`public/${file}`, await renderIcon(icon, size))
  // The renderer fills the corners. The store also requires the alpha channel itself to be absent.
  const square = PNG.sync.read(Buffer.from(await renderIcon(icon, 1024)))
  writeFileSync(app.icon, PNG.sync.write(square, { colorType: 2 }))

  mkdirSync('public/share', { recursive: true })
  const thumbnail = (id: string) => readFileSync('public' + thumbnailUrl(id))
  const line = 'In your browser. No account, no watermark.'
  for (const [path, words] of [['/', line], ['/app/', 'On your phone, without internet. No account, no watermark.']] as const) {
    writeFileSync('public' + sharePictureUrl(path), await renderSharePicture({
      icon, title: 'Free design app', line: words, columns: 4, ratio: 4 / 3,
      pictures: JOBS.map(({ slug }) => thumbnail(`${slug}/${OPENS_WITH[slug][0]}`)),
    }))
  }
  for (const job of JOBS) {
    const ratio = job.defaultWidth / job.defaultHeight
    // Two rows of three wide ones, or one row of four.
    const [columns, count] = ratio > 1 ? [3, 6] : [4, 4]
    writeFileSync('public' + sharePictureUrl(job.path), await renderSharePicture({
      icon, title: makerName(job), line, columns, ratio,
      pictures: OPENS_WITH[job.slug].slice(0, count).map((slug) => thumbnail(`${job.slug}/${slug}`)),
    }))
  }
}
