/// <reference types="vitest/config" />
import { execFile, execFileSync } from 'node:child_process'
import { hash } from 'node:crypto'
import { globSync, readdirSync, readFileSync } from 'node:fs'
import { isAbsolute, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig, runnerImport, type Plugin, type ViteDevServer } from 'vite'
import { licensesPage } from '@hubnx/web-parts/licenses'
import { canvasTextLabel } from './src/engine/canvas-text.ts'
import { JOBS, getJob } from './src/jobs.ts'
import { appContent } from './src/pages/app-content.ts'
import { jobContent, type Template } from './src/pages/job-content.ts'
import { checkPageHead, SITE_URL } from './src/pages/seo.ts'
import { templateContent, templateSitemap } from './src/pages/template-content.ts'
import { siteHtml } from './src/pages/site.ts'
import { startContent } from './src/pages/start-content.ts'
import { imageSize } from './src/engine/template-source.ts'
import { templateTree, type TemplateTree } from './src/engine/template-tree.ts'
import { appearanceInitScript } from './src/styles/appearance.ts'
import { parseTemplateMeta } from './src/templates/parse-meta.ts'
import { templatePath, templatePictureUrl, templateUrl } from './src/templates/paths.ts'
import { textToCodePlugin } from './scripts/text-to-code-plugin.ts'
import { browserImportsPlugin } from './scripts/browser-imports-plugin.ts'
import { editorPreloadPlugin } from './scripts/engine-preload-plugin.ts'

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const thumbnailScript = page('./scripts/render-template-thumbnails.ts')
// Spawn Node directly so dev refresh never imports through Vite's closed config runner.
const runThumbnails = (dir: string) => new Promise<void>((resolve, reject) => {
  execFile(process.execPath, [thumbnailScript], { cwd: dir }, (error) => (error ? reject(error) : resolve()))
})
// Fonts are files, not code, so the licenses plugin sees none of them. Ours are in public/fonts/ (src/engine/font-catalogue.ts
// names the commit they came from). The engine brings some too: Caveat, which is among ours, and the three below. Its Arabic
// font has no notice beside it; the copyright line inside the font is that of its sister, at another address.
export const fontNotices = () => {
  const folder = page('./public/fonts/')
  const engine = (name: string) => readFileSync(page(`./node_modules/@open-pencil/core/assets/${name}-OFL.txt`), 'utf8')
  return [
    ...readdirSync(folder).filter((name) => !name.includes('.')).map((family) => ({
      name: `Font: ${family}`,
      source: `https://github.com/google/fonts/tree/5026800714d07231937d92eb4cceabf06e05d74e/ofl/${family}`,
      text: readFileSync(`${folder}${family}/OFL.txt`, 'utf8'),
    })),
    { name: 'Font: Inter', text: engine('Inter') },
    { name: 'Font: Noto Naskh Arabic', text: engine('NotoSansSymbols').replace('notofonts/symbols', 'notofonts/arabic') },
    { name: 'Font: OpenPencil Emoji Metrics, derived from Noto Color Emoji', text: engine('OpenPencilEmojiMetrics') },
  ].map((font) => ({ ...font, license: 'OFL-1.1' }))
}
// CC0 asks for no credit. The people who took the photos get one all the same, and anyone can check where each came from.
const photoNotice = () => {
  const credits: Record<string, Record<'title' | 'author' | 'page', string>> = JSON.parse(readFileSync(page('./licenses/pictures.json'), 'utf8'))
  const photos = Object.values(credits).map(({ title, author, page: address }) => `${title}\nby ${author}\n${address}`)
  return {
    name: 'Photos in the templates',
    license: 'CC0-1.0',
    text: [
      `${photos.length} photos from Wikimedia Commons, each dedicated to the public domain under CC0 1.0 Universal:\nhttps://creativecommons.org/publicdomain/zero/1.0/`,
      ...photos,
    ].join('\n\n'),
  }
}
// The app stores' terms don't go with the GPL, so the copies there take elkjs under its other license, which asks us to say
// where its source code is. One sentence that is right in both places.
const elkNotice = {
  name: 'elkjs: which license, and its source code',
  license: 'EPL-2.0 OR GPL-3.0-or-later',
  text: 'hubnx Design uses elkjs under GPL-3.0-or-later on its website, and under EPL-2.0 in its app for phones and tablets.\nIts source code is available under both licenses at https://github.com/kieler/elkjs',
}
export const noticesAtSource = () => {
  const folder = page('./licenses/at-source/')
  const files = readdirSync(folder).filter((name) => name.endsWith('.txt'))
  return Object.fromEntries(files.map((name) => [name.slice(0, -4).replace('__', '/'), readFileSync(folder + name, 'utf8')]))
}

function sampleWords(node: TemplateTree): string[] {
  if (node.type === 'text') return [node.children.join('').trim()]
  return node.children.flatMap(child => typeof child === 'string' ? [] : sampleWords(child))
}

function readMetadata(root = page('.')) {
  const entries: Record<string, ReturnType<typeof parseTemplateMeta>> = {}
  // Keep the sample copy in Node. Only entries go into the editor's virtual module.
  const texts = new Map<string, string[]>()
  const files: string[] = []
  const warnings: string[] = []
  for (const file of globSync('templates/**/*.jsx', { cwd: root })) {
    const path = '/' + file.replaceAll('\\', '/')
    files.push(path)
    try {
      const { id } = templatePath(path.slice('/templates/'.length))
      const source = readFileSync(join(root, file), 'utf8')
      const meta = parseTemplateMeta(source)
      texts.set(id, sampleWords(templateTree(source)))
      entries[path] = meta
    } catch (error) {
      warnings.push(`design.template.skipped: ${file}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return { entries, texts, files, warnings }
}

const isTemplateFile = (root: string, file: string) => {
  const rel = relative(join(root, 'templates'), file)
  return !rel.startsWith('..') && !isAbsolute(rel) && rel.endsWith('.jsx')
}

export function createTemplateMetadataPlugin(
  options: { root?: string; refreshThumbnails?: (root: string) => Promise<unknown> } = {},
) {
  let root = options.root ?? page('.')
  let metadata: ReturnType<typeof readMetadata> | undefined
  let devServer: ViteDevServer | undefined
  let refresh: Promise<unknown> = Promise.resolve()
  const refreshThumbnails = options.refreshThumbnails ?? runThumbnails
  return {
    name: 'design-template-metadata',
    api: { texts: (id: string) => metadata!.texts.get(id)! },
    configResolved(config) {
      if (!options.root) root = config.root
    },
    configureServer(server) {
      if (!server.config.server.middlewareMode) devServer = server
    },
    resolveId(id) {
      if (id === 'virtual:template-meta') return '\0' + id
    },
    load(id) {
      if (id !== '\0virtual:template-meta') return
      metadata ??= readMetadata(root)
      for (const path of metadata.files) this.addWatchFile(join(root, path.slice(1)))
      for (const warning of metadata.warnings) this.warn(warning)
      return `export default ${JSON.stringify(metadata.entries)}`
    },
    async watchChange(file) {
      if (!isTemplateFile(root, file)) return
      metadata = undefined
      catalogue = undefined
      if (!devServer || (this.environment && this.environment.name !== 'client')) return
      const mod = devServer.moduleGraph.getModuleById('\0virtual:template-meta')
      if (mod) devServer.moduleGraph.invalidateModule(mod)
      refresh = refresh.then(() => refreshThumbnails(root), () => refreshThumbnails(root))
        .catch((error) => { console.error('design.thumbnail.failed', file, error) })
      await refresh
    },
  } satisfies Plugin
}

const templateMetadata = createTemplateMetadataPlugin()

// `/templates/x.jsx?tree` is the template as a plain tree, built here in Node: the browser never turns JSX text into
// a tree itself, because that runs `new Function`, which the site's content policy refuses (src/engine/template-tree.ts).
export const templateTrees: Plugin = {
  name: 'design-template-trees',
  enforce: 'pre',
  load(id) {
    const [file, query] = id.split('?')
    if (query !== 'tree' || !file!.endsWith('.jsx')) return
    this.addWatchFile(file!)
    try {
      const tree = templateTree(readFileSync(file!, 'utf8'))
      return { code: `export default JSON.parse(${JSON.stringify(JSON.stringify(tree))})`, moduleType: 'js' }
    } catch (error) {
      this.warn(`design.template.skipped: ${file}: ${error instanceof Error ? error.message : String(error)}`)
      return { code: 'export default null', moduleType: 'js' }
    }
  },
}

// The catalogue needs Vite's import.meta.glob and the editor's virtual metadata module.
function loadCatalogue() {
  return runnerImport<typeof import('./src/templates/catalogue.ts')>('./src/templates/catalogue.ts', {
    plugins: [templateMetadata, templateTrees],
  })
}
let catalogue: ReturnType<typeof loadCatalogue> | undefined

async function galleries() {
  catalogue ??= loadCatalogue()
  const { listTemplates } = (await catalogue).module
  return JOBS.map(job => listTemplates(job.slug))
}

const shell = 'template/index.html'
function templatePage(html: string, gallery: Template[], template: Template) {
  const size = imageSize(readFileSync(page('./public' + templatePictureUrl(template.id))))
  if (!size) throw new Error(`design.template.picture_invalid: ${template.id}`)
  return templateContent(html, template, gallery, templateMetadata.api.texts(template.id), size)
}

// The site's content policy allows only same-origin scripts. A classic script in the head
// applies the saved settings before the first paint, even while the editor module loads.
const appearanceScript = appearanceInitScript()
const appearanceFile = `assets/appearance-${hash('sha256', appearanceScript).slice(0, 16)}.js`
const appearanceUrl = '/' + appearanceFile

export default defineConfig({
  appType: 'mpa',
  resolve: { alias: {
    // The pinned package exports feedback-link, but only imports its sibling dialog internally.
    '@hubnx/web-parts/feedback-dialog': page('./node_modules/@hubnx/web-parts/feedback-dialog.ts'),
  } },
  // The engine's background workers are bundles of their own, under the same policy.
  worker: { plugins: () => [textToCodePlugin(), browserImportsPlugin()] },
  plugins: [
    vue(),
    textToCodePlugin(),
    canvasTextLabel,
    templateMetadata,
    templateTrees,
    editorPreloadPlugin(),
    browserImportsPlugin(),
    {
      name: 'design-template-pages',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          const { pathname } = new URL(req.url!, 'http://localhost')
          if (!getJob(pathname.split('/')[1]!) || !/^\/[^/]+\/[^/]+\/$/.test(pathname)) return next()
          try {
            for (const gallery of await galleries()) {
              const template = gallery.find(t => templateUrl(t.id) === pathname)
              if (!template) continue
              const html = templatePage(readFileSync(page(shell), 'utf8'), gallery, template)
              const content = await server.transformIndexHtml(pathname, html)
              res.setHeader('Content-Type', 'text/html; charset=utf-8')
              res.end(content)
              return
            }
            next()
          } catch (error) { next(error) }
        })
      },
      generateBundle: {
        order: 'post',
        async handler(_, bundle) {
          const entry = bundle[shell]
          if (entry?.type !== 'asset') return // The phone app has no shell.
          const groups = await galleries()
          for (const gallery of groups) {
            for (const template of gallery) {
              const fileName = `${template.id}/index.html`
              const html = templatePage(String(entry.source), gallery, template)
              checkPageHead(html, { path: `/${fileName}` })
              this.emitFile({ type: 'asset', fileName, source: html })
            }
          }
          delete bundle[shell]
          this.emitFile({ type: 'asset', fileName: 'templates.xml', source: templateSitemap(groups.flat()) })
        },
      },
      configResolved(config) {
        // Build runs thumbnails before Vite. Dev needs them before Vite indexes public/.
        if (config.command === 'serve' && this.meta.watchMode && !config.server.middlewareMode) {
          execFileSync(process.execPath, [thumbnailScript], { cwd: config.root, stdio: 'inherit' })
        }
      },
      transformIndexHtml: {
        order: 'pre',
        async handler(html, { path, server }) {
          if (path === '/app/index.html') return appContent(html)
          const job = getJob(path.slice(1).replace(/\/(?:index\.html)?$/, ''))
          if (!job && path !== '/index.html') return html
          catalogue ??= loadCatalogue()
          const { listTemplates } = (await catalogue).module
          const content = job ? jobContent(html, job, listTemplates(job.slug)) : startContent(html, listTemplates)
          // Production extracts the script's CSS. Dev needs a stylesheet with scripts off.
          if (!server) return content
          return { html: content, tags: [{ tag: 'link', attrs: { rel: 'stylesheet', href: `/src/pages/${job ? 'job' : 'shell'}.css` } }] }
        },
      },
    },
    {
      name: 'design-appearance',
      resolveId(id) { if (id === appearanceUrl) return id },
      load(id) { if (id === appearanceUrl) return appearanceScript },
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: appearanceFile, source: appearanceScript })
      },
      transformIndexHtml() {
        return [{ tag: 'script', injectTo: 'head-prepend', attrs: { src: appearanceUrl } }]
      },
    },
    {
      name: 'design-pages',
      transformIndexHtml: { order: 'pre', handler: siteHtml },
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const { pathname, search } = new URL(req.url!, 'http://localhost')
          if (pathname === '/editor' || pathname.startsWith('/editor/')) {
            res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
            res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
          }
          // Vite only looks for a folder's index.html with a trailing slash.
          if (pathname === '/editor' || getJob(pathname.slice(1))) req.url = pathname + '/' + search
          next()
        })
      },
    },
    {
      name: 'design-check-head',
      apply: 'build',
      transformIndexHtml: { order: 'post', handler: checkPageHead },
    },
    licensesPage({
      siteUrl: SITE_URL,
      // Notices for shipped packages that carry none: licenses/at-source/README.md says where each came from.
      atSource: noticesAtSource(),
      extras: [...fontNotices(), photoNotice(), elkNotice],
      decisions: {
        // Offered as EPL-2.0 OR GPL-3.0-or-later. hubnx Design is AGPL-3.0, and takes elkjs under
        // GPL-3.0-or-later, which GPL-3.0 section 13 lets combine with AGPL-3.0 code.
        // Its package.json writes the licence as "MIT License" rather than the SPDX id; the LICENSE file it ships is MIT.
        '@figma/plugin-typings': 'MIT: its package.json spells it "MIT License"; the LICENSE file it ships is the MIT text.',
        argparse: 'PSF-2.0 permits redistribution. We ship the JavaScript port unchanged and retain the PSF copyright and license on this page.',
        elkjs: 'On the site under GPL-3.0-or-later, which combines with hubnx Design’s AGPL-3.0 (GPL-3.0 §13); in the stores under EPL-2.0 (elkNotice).',
      },
    }),
  ],
  build: {
    target: 'es2023',
    chunkSizeWarningLimit: 3000,
    rolldownOptions: {
      input: {
        start: page('./index.html'),
        template: page(shell),
        editor: page('./editor/index.html'),
        about: page('./about/index.html'),
        app: page('./app/index.html'),
        'open-figma-file': page('./open-figma-file/index.html'),
        feedback: page('./feedback/index.html'),
        privacy: page('./privacy/index.html'),
        terms: page('./terms/index.html'),
        licenses: page('./licenses/index.html'),
        // What the site shows for an address without a page.
        notFound: page('./404.html'),
        ...Object.fromEntries(JOBS.map(({ slug, path }) => [slug, page(`.${path}index.html`)])),
      },
    },
  },
  // A test worker whose vitest died ends itself (tests/helpers/orphan-watchdog.ts): first, always.
  // Six workers, 60 s a test, and 240 s for what runs before a file's tests: phone-pages.test.ts builds the phone's pages there,
  // over a minute beside other work (a release stopped on it, 2027-01-01).
  // Vitest's default is about a worker per core: on a busy computer they starved, a different
  // test timed out each run, workers failed to start, and the suite took 165–347 s. Six workers ran all 301 tests of the
  // time in 32 s at the same load. The limit only catches a hang, since no test here measures speed.
  test: {
    // Run the canvas text session through the same label transform as the browser.
    server: { deps: { inline: ['@open-pencil/vue/dist/canvas/text-edit'] } },
    setupFiles: ['./tests/helpers/orphan-watchdog.ts'],
    maxWorkers: 6,
    testTimeout: 60_000,
    hookTimeout: 240_000,
    alias: { 'vitest-environment-vue-client': page('./tests/helpers/vue-client.ts') },
  },
})
