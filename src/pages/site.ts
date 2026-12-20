import { moreFromHubNexus } from '@hubnx/web-parts/more-from-hub-nexus'
import type { IndexHtmlTransformContext, IndexHtmlTransformResult } from 'vite'

const footer = `<nav aria-label="About hubnx Design">
  <a href="/about/">About</a>
  <a href="/privacy/">Privacy</a>
  <a href="/terms/">Terms</a>
  <a href="/licenses/">Licenses</a>
</nav>`

export function siteHtml(html: string, { path }: IndexHtmlTransformContext): IndexHtmlTransformResult {
  if (path.startsWith('/editor/')) return html

  return {
    html: html.replace('<!--more-from-hub-nexus-->', () =>
      // @ts-expect-error The pinned AppSlug omits Design. Only a matching slug is filtered out.
      moreFromHubNexus({ self: 'design' })),
    tags: [
      { tag: 'link', injectTo: 'head', attrs: { rel: 'stylesheet', href: '/src/pages/site.css' } },
      { tag: 'header', injectTo: 'body-prepend', children: '<a href="/">hubnx Design</a>' },
      { tag: 'footer', injectTo: 'body', children: footer },
    ],
  }
}
