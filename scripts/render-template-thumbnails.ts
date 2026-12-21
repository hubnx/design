import { createHash } from 'node:crypto'
import { existsSync, globSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { templatePath, thumbnailUrl } from '../src/templates/paths.ts'

async function render(source: string) {
  // A cache hit shouldn't even start CanvasKit.
  const { renderTemplateThumbnail } = await import('../src/engine/node-thumbnails.ts')
  return renderTemplateThumbnail(source)
}

function writeFileAtomically(target: string, data: Uint8Array | string) {
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target + '.tmp', data)
  renameSync(target + '.tmp', target)
}

const cacheInputs = [
  'public/fonts/**/*.{ttf,otf,woff,woff2}',
  'src/engine/{node-thumbnails,node-fonts,fonts,font-catalogue,templates,template-source,icons}.ts',
  'scripts/render-template-thumbnails.ts',
  'package.json',
]

function rendererHash(root: string) {
  const hash = createHash('sha256')
  for (const file of globSync(cacheInputs, { cwd: root }).sort()) {
    const bytes = readFileSync(join(root, file))
    hash.update(file).update('\0').update(String(bytes.length)).update('\0').update(bytes).update('\0')
  }
  return hash.digest('hex')
}

export async function renderThumbnails(root = process.cwd(), draw = render) {
  const manifest = join(root, 'node_modules/.cache/design-thumbnails/manifest.json')
  const cached: Record<string, string> = existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf8')) : {}
  const hashes: Record<string, string> = {}
  const inputs = join(root, 'templates')
  const outputs = join(root, 'public/thumbnails')
  const envHash = rendererHash(root)
  const keep = new Set<string>()
  let rendered = 0
  for (const file of globSync('**/*.jsx', { cwd: inputs })) {
    const { id } = templatePath(file)
    if (hashes[id]) throw new Error(`Duplicate template id: ${id}`)
    const source = readFileSync(join(inputs, file), 'utf8')
    hashes[id] = createHash('sha256').update(envHash).update('\0').update(source).digest('hex')
    const target = join(root, 'public', thumbnailUrl(id))
    keep.add(target)
    if (cached[id] === hashes[id] && existsSync(target)) continue
    try {
      const bytes = await draw(source)
      // An interrupted run must never leave old hashes pointing at new images.
      if (rendered === 0) rmSync(manifest, { force: true })
      writeFileAtomically(target, bytes)
    } catch (cause) {
      throw new Error(`design.thumbnail.failed: ${file}`, { cause })
    }
    rendered++
  }
  for (const file of globSync('**/*.webp', { cwd: outputs })) {
    const path = join(outputs, file)
    if (!keep.has(path)) rmSync(path)
  }
  writeFileAtomically(manifest, JSON.stringify(hashes))
  return { rendered, skipped: keep.size - rendered }
}

if (import.meta.main) console.log('design.thumbnails', await renderThumbnails())
