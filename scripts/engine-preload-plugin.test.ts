import { expect, test } from 'vitest'
import { JOBS } from '../src/jobs.ts'
import { editorPreloadPlugin } from './engine-preload-plugin.ts'

type SyntheticAsset = { type: 'asset'; fileName: string; source: string | Uint8Array }
type SyntheticChunk = { type: 'chunk'; fileName: string; imports: string[]; dynamicImports: string[] }
type SyntheticBundle = Record<string, SyntheticAsset | SyntheticChunk>

const htmlAsset = (fileName: string, head: string): SyntheticAsset => ({
  type: 'asset',
  fileName,
  source: `<!doctype html>\n<html lang="en">\n  <head>\n    ${head}\n  </head>\n  <body></body>\n</html>`,
})

const chunk = (fileName: string, imports: string[] = [], dynamicImports: string[] = []): SyntheticChunk => ({
  type: 'chunk',
  fileName,
  imports,
  dynamicImports,
})

function runGenerateBundle(bundle: SyntheticBundle) {
  const plugin = editorPreloadPlugin()
  const hook = plugin.generateBundle
  const fn = typeof hook === 'function' ? hook : hook?.handler
  ;(fn as (options: unknown, bundle: SyntheticBundle) => void)({}, bundle)
}

function createSyntheticBundle(): SyntheticBundle {
  const bundle: SyntheticBundle = {
    'editor/index.html': htmlAsset(
      'editor/index.html',
      '<title>Editor</title>\n    <script type="module" crossorigin src="/assets/editor-aaa.js"></script>',
    ),
    'assets/editor-aaa.js': chunk(
      'assets/editor-aaa.js',
      ['assets/vue-bbb.js', 'assets/engine-ccc.js'],
      ['assets/elk-ddd.js', 'assets/pptxgen-eee.js'],
    ),
    'assets/vue-bbb.js': chunk('assets/vue-bbb.js'),
    'assets/engine-ccc.js': chunk('assets/engine-ccc.js'),
    'assets/elk-ddd.js': chunk('assets/elk-ddd.js'),
    'assets/pptxgen-eee.js': chunk('assets/pptxgen-eee.js'),
    'assets/canvaskit-abc.wasm': { type: 'asset', fileName: 'assets/canvaskit-abc.wasm', source: new Uint8Array([0]) },
    'assets/html-engine-xyz.wasm': { type: 'asset', fileName: 'assets/html-engine-xyz.wasm', source: new Uint8Array([0]) },
    'index.html': htmlAsset('index.html', '<title>hubnx Design</title>'),
    'about/index.html': htmlAsset('about/index.html', '<title>About</title>'),
    'privacy/index.html': htmlAsset('privacy/index.html', '<title>Privacy</title>'),
    'terms/index.html': htmlAsset('terms/index.html', '<title>Terms</title>'),
    'licenses/index.html': htmlAsset('licenses/index.html', '<title>Licenses</title>'),
  }
  for (const { slug, title } of JOBS) {
    bundle[`${slug}/index.html`] = htmlAsset(`${slug}/index.html`, `<title>${title} maker</title>`)
  }
  return bundle
}

test('runs only on build after HTML emission', () => {
  const plugin = editorPreloadPlugin()
  expect(plugin.apply).toBe('build')
  expect(plugin.enforce).toBe('post')
})

test('injects prefetch links for editor entry, direct static JS imports, and canvaskit wasm into job pages only', () => {
  const bundle = createSyntheticBundle()
  runGenerateBundle(bundle)

  const expectedTags = [
    '<link rel="prefetch" href="/assets/editor-aaa.js" as="script" crossorigin>',
    '<link rel="prefetch" href="/assets/vue-bbb.js" as="script" crossorigin>',
    '<link rel="prefetch" href="/assets/engine-ccc.js" as="script" crossorigin>',
    '<link rel="prefetch" href="/assets/canvaskit-abc.wasm" as="fetch" crossorigin>',
  ]

  for (const { slug } of JOBS) {
    const html = (bundle[`${slug}/index.html`] as SyntheticAsset).source as string
    const head = html.slice(0, html.indexOf('</head>'))
    const links = [...head.matchAll(/<link\b[^>]*rel="prefetch"[^>]*>/g)].map((match) => match[0])

    expect(links, slug).toEqual(expectedTags)
    expect(html, slug).not.toContain('elk-ddd.js')
    expect(html, slug).not.toContain('pptxgen-eee.js')
    expect(html, slug).not.toContain('html-engine-xyz.wasm')
    expect(html, slug).not.toContain('<script')

    for (const tag of links) {
      const href = tag.match(/href="([^"]+)"/)?.[1]
      expect(href, `${slug}: ${tag}`).toMatch(/^\//)
      expect(bundle[href!.slice(1)], `${slug}: ${href}`).toBeDefined()
    }
  }

  for (const untouched of ['index.html', 'about/index.html', 'privacy/index.html', 'terms/index.html', 'licenses/index.html', 'editor/index.html']) {
    const html = (bundle[untouched] as SyntheticAsset).source as string
    expect(html, untouched).not.toContain('rel="prefetch"')
  }
})

test('leaves job pages unchanged when editor/index.html is absent from the bundle', () => {
  const bundle = createSyntheticBundle()
  delete bundle['editor/index.html']
  const before = (bundle['flyer/index.html'] as SyntheticAsset).source
  runGenerateBundle(bundle)
  expect((bundle['flyer/index.html'] as SyntheticAsset).source).toBe(before)
})
