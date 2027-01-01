import { createHash } from 'node:crypto'
import { existsSync, globSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pictureUrl, templatePath, templatePictureUrl, thumbnailUrl } from '../src/templates/paths.ts'
import { writeFileAtomically } from './write-file-atomically.ts'

async function render(source: string, pictures?: Record<string, string>) {
  // A cache hit shouldn't even start CanvasKit.
  const { renderTemplateThumbnail } = await import('../src/engine/node-thumbnails.ts')
  return renderTemplateThumbnail(source, pictures)
}

const cacheInputs = [
  'public/fonts/**/*.{ttf,otf,woff,woff2}',
  'src/engine/{node-thumbnails,node-fonts,fonts,font-catalogue,templates,template-source,template-tree,icons}.ts',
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
  const outputs = join(root, 'public')
  const photos = join(inputs, 'pictures.json')
  const slots: Record<string, Record<string, string>> = existsSync(photos) ? JSON.parse(readFileSync(photos, 'utf8')) : {}
  const envHash = rendererHash(root)
  let rendered = 0
  for (const file of globSync('**/*.jsx', { cwd: inputs })) {
    let id: string
    try {
      id = templatePath(file).id
    } catch (error) {
      console.warn('design.thumbnail.skipped', file, error instanceof Error ? error.message : String(error))
      continue
    }
    if (hashes[id]) throw new Error(`Duplicate template id: ${id}`)
    const source = readFileSync(join(inputs, file), 'utf8')
    const pictures = slots[id] ?? {}
    const hash = createHash('sha256').update(envHash).update('\0').update(source).update(JSON.stringify(pictures))
    for (const name of Object.values(pictures)) hash.update(readFileSync(join(root, 'public', pictureUrl(name))))
    const digest = hash.digest('hex')
    const target = join(outputs, thumbnailUrl(id))
    const large = join(outputs, templatePictureUrl(id))
    if (cached[id] === digest && existsSync(target) && existsSync(large)) {
      hashes[id] = digest
      continue
    }
    try {
      const { thumbnail, picture } = await draw(source, pictures)
      // An interrupted run must never leave old hashes pointing at new images.
      if (rendered === 0) rmSync(manifest, { force: true })
      writeFileAtomically(target, thumbnail)
      writeFileAtomically(large, picture)
    } catch (error) {
      console.warn('design.thumbnail.skipped', file, error instanceof Error ? error.message : String(error))
      continue
    }
    hashes[id] = digest
    rendered++
  }
  const keep = new Set(Object.keys(hashes).flatMap(id => [join(outputs, thumbnailUrl(id)), join(outputs, templatePictureUrl(id))]))
  for (const file of globSync(['thumbnails/**/*.webp', 'template-pictures/**/*.jpg'], { cwd: outputs })) {
    const path = join(outputs, file)
    if (!keep.has(path)) rmSync(path)
  }
  writeFileAtomically(manifest, JSON.stringify(hashes))
  return { rendered, skipped: Object.keys(hashes).length - rendered }
}

if (import.meta.main) console.log('design.thumbnails', await renderThumbnails())
