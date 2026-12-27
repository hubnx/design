import type { Plugin } from 'vite'
import { JOBS } from '../src/jobs.ts'

const EDITOR_HTML = 'editor/index.html'
const SCRIPT_SRC = /<script\b[^>]*\s+src=["']([^"']+)["']/gi
const CANVASKIT_WASM = /(?:^|\/)canvaskit[^/]*\.wasm$/i
const HEAD_CLOSE = /([ \t]*)<\/head>/i

type BundleAsset = { type: 'asset'; fileName: string; source: string | Uint8Array }
type BundleChunk = { type: 'chunk'; fileName: string; imports: string[]; dynamicImports: string[] }
type OutputEntry = BundleAsset | BundleChunk

function readSource(entry: OutputEntry | undefined) {
  if (entry?.type !== 'asset') return undefined
  return typeof entry.source === 'string' ? entry.source : new TextDecoder().decode(entry.source)
}

function editorPrefetchTags(bundle: Record<string, OutputEntry>) {
  const editorHtml = readSource(bundle[EDITOR_HTML])
  if (!editorHtml) return []

  const scripts = new Set<string>()
  for (const match of editorHtml.matchAll(SCRIPT_SRC)) {
    const file = match[1]!.replace(/^\.?\/+/, '')
    const entry = bundle[file]
    if (entry?.type !== 'chunk') continue
    scripts.add(file)
    for (const imported of entry.imports) {
      if (bundle[imported]?.type === 'chunk') scripts.add(imported)
    }
  }
  if (scripts.size === 0) return []

  const wasms = Object.entries(bundle)
    .filter(([file, entry]) => entry.type === 'asset' && CANVASKIT_WASM.test(file))
    .map(([file]) => file)

  // Prefetch runs at lowest priority after the job page finishes rendering, never parses or
  // executes Vue/OpenPencil on plain HTML pages, and browsers skip it when Save-Data is on.
  return [
    ...[...scripts].map((file) => `<link rel="prefetch" href="/${file}" as="script" crossorigin>`),
    ...wasms.map((file) => `<link rel="prefetch" href="/${file}" as="fetch" crossorigin>`),
  ]
}

export function editorPreloadPlugin(): Plugin {
  return {
    name: 'design-editor-preload',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const tags = editorPrefetchTags(bundle)
      if (tags.length === 0) return
      for (const { slug } of JOBS) {
        const page = bundle[`${slug}/index.html`]
        const html = readSource(page)
        if (!html || !HEAD_CLOSE.test(html)) continue
        const asset = page as BundleAsset
        asset.source = html.replace(HEAD_CLOSE, (_, indent: string) =>
          `${tags.map((tag) => `${indent}  ${tag}\n`).join('')}${indent}</head>`)
      }
    },
  }
}
