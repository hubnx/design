import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { relative } from 'node:path'
import { build, createServer, type InlineConfig } from 'vite'
import config from '../../vite.config.ts'

// Use the DOM parser already shipped with the engine in Node.
const engine = createRequire(createRequire(import.meta.url).resolve('@open-pencil/core'))
export const { DOMParser, XMLSerializer, Node } = engine('@xmldom/xmldom')

export function parsePage(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
}

export async function builtPages(options: InlineConfig) {
  const pages: Record<string, string> = {}
  const result = await build({
    ...options, configLoader: 'runner', logLevel: 'error',
    build: { write: false, minify: false, ...options.build },
  })
  for (const bundle of [result].flat()) {
    if (!('output' in bundle)) throw new Error('Expected a build, got a watcher')
    for (const file of bundle.output) {
      if (file.type === 'asset' && file.fileName.endsWith('.html')) pages[file.fileName] = String(file.source)
    }
  }
  return pages
}

// Let Vite insert the tags in document order, without opening a port or watching files.
export async function transformedPages() {
  const pages: Record<string, string> = {}
  const vite = await createServer({
    configFile: false, plugins: config.plugins,
    server: { middlewareMode: true, watch: null, hmr: false, preTransformRequests: false },
    optimizeDeps: { noDiscovery: true },
  })
  try {
    const inputs = config.build!.rolldownOptions!.input as Record<string, string>
    for (const [name, file] of Object.entries(inputs)) {
      pages[name] = await vite.transformIndexHtml('/' + relative('.', file), readFileSync(file, 'utf8'))
    }
    return pages
  } finally {
    await vite.close()
  }
}
