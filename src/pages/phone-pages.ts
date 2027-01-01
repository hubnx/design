import { readFileSync } from 'node:fs'
import { NewTabNote } from '@hubnx/web-parts/external-links'

const privacy = readFileSync(new URL('../../phone/privacy.html', import.meta.url), 'utf8').trim()
export const policy = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self' data: blob:; object-src 'none'; base-uri 'self'; form-action 'self'"

const changes: Record<string, [string, string][]> = {
  '/index.html': [
    ['A free design app in your browser. No account, and no watermark on any download.',
      'A free design app. No account, and no watermark on anything you save.'],
    ['Drop or paste a file here', 'Choose a file from this device'],
    ['Your designs stay in this browser. It can clear them (Safari after 7 days without a visit), so keep a copy with Save as file.',
      'Your designs stay on this device, in this app. Deleting the app deletes them, so keep a copy with Save as file.'],
  ],
  '/about/index.html': [['you can try Design in your browser without creating an account.', 'you can try Design without creating an account.']],
  '/terms/index.html': [['These terms are about the app as we provide it and this website.', 'These terms are about the app as we provide it.']],
  '/banner/index.html': [['Website hero', 'Page header']],
}

/** Runs last, on the markup the site and the licenses plugin have already filled in. */
export function phonePage(path: string, html: string): string {
  html = html.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${policy}">`)
    .replace(/<link rel="canonical"[^>]*>|<meta (?:property|name)="(?:og|twitter):[^>]*>/g, '')
    .replace(/<script type="application\/ld\+json">.*?<\/script>/gs, '')
  html = html.replace(/<section class="by-name">.*?<\/section>/s, '')
  // Apple refuses an app that names another phone's store.
  html = html.replace(/<p class="app-line">.*?<\/p>|<a href="\/app\/">Phone app<\/a>/gs, '')
  if (path === '/privacy/index.html') html = html.replace(/<main\b.*?<\/main>/s, () => privacy)
  if (path === '/index.html') html = html.replace(/<section class="(?:what-it-does|more-apps)">.*?<\/section>/gs, '')
  if (['/about/index.html', '/privacy/index.html', '/terms/index.html'].includes(path)) {
    html = html.replace(/<meta name="description"[^>]*>/, '')
  }
  const about = path === '/about/index.html'
  if (about) html = html.replace(/<title>.*?<\/title>/, '<title>About hubnx Design</title>')
    .replace(/<h2>More from Hub Nexus<\/h2>.*?<div class="more-from-hub-nexus">.*?<\/div>/s, '')
  // Keep source addresses available to copy without opening an external page.
  if (path === '/licenses/index.html') html = html.replace(/<a href="(https?:[^"]+)"[^>]*>(.*?)<\/a>/gs,
    (_, url, label) => `${label.replace(NewTabNote, '')} (${url})`)
  for (const [was, now] of changes[path] ?? []) {
    if (html.split(was).length !== 2) throw new Error(`${path} needs exactly one “${was}”`)
    html = html.replace(was, () => now)
  }
  const end = html.indexOf('</main>')
  return html.replace(/<a\b[^>]* href="\/feedback\/"[^>]*>(.*?)<\/a>/gs, (_, words, at) =>
    `<a href="mailto:design@hubnx.com">${about && at < end ? words : 'Write to us'}</a>`)
}
