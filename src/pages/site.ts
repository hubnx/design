import { openOutboundLinksInNewTab } from '@hubnx/web-parts/external-links'
import { moreFromHubNexus } from '@hubnx/web-parts/more-from-hub-nexus'
import type { HtmlTagDescriptor, IndexHtmlTransformContext, IndexHtmlTransformResult } from 'vite'
import { MAX_IMPORT_BYTES } from '../open-formats.ts'
import { SITE_URL, staticPageHead } from './seo.ts'

// scripts/render-site-pictures.ts draws the second from the first.
const icons: HtmlTagDescriptor[] = [
  { tag: 'link', injectTo: 'head', attrs: { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' } },
  { tag: 'link', injectTo: 'head', attrs: { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' } },
]

const footer = `<nav aria-label="About hubnx Design">
  <a href="/about/">About</a>
  <a href="/app/">Phone app</a>
  <a href="/privacy/">Privacy</a>
  <a href="/terms/">Terms</a>
  <a href="/licenses/">Licenses</a>
  <a href="/feedback/">Feedback</a>
</nav>
<button type="button" class="appearance-trigger" data-appearance-open aria-haspopup="dialog">Appearance</button>`

export function siteHtml(html: string, { path }: IndexHtmlTransformContext): IndexHtmlTransformResult {
  if (path.startsWith('/editor/')) return icons

  html = html.replace('<!--page-head-->', () => staticPageHead(path))
    .replace('<!--import-limit-->', String(MAX_IMPORT_BYTES / 1024 ** 2))
  return {
    html: openOutboundLinksInNewTab(html.replace('<!--more-from-hub-nexus-->', () =>
      moreFromHubNexus({ self: 'design' })), SITE_URL),
    tags: [
      ...icons,
      { tag: 'link', injectTo: 'head', attrs: { rel: 'stylesheet', href: '/src/pages/site.css' } },
      { tag: 'header', injectTo: 'body-prepend', children: '<a href="/"><img src="/favicon.svg" alt="" width="28" height="28">hubnx Design</a>' },
      { tag: 'footer', injectTo: 'body', children: footer },
      { tag: 'script', injectTo: 'body', attrs: { type: 'module', src: '/src/pages/appearance-control.ts' } },
      { tag: 'script', injectTo: 'body', attrs: { type: 'module', src: '/src/pages/feedback-links.ts' } },
    ],
  }
}
