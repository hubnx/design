import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fontCatalogue } from '../src/engine/font-catalogue.ts'
import { buildSlideTheme } from '../src/theme-export/build.ts'
import { slideLooks } from '../src/theme-export/slide-looks.ts'
import { writeFileAtomically } from './write-file-atomically.ts'

export async function exportSlideThemes(root = process.cwd(), outDir: string) {
  const notices: Record<string, string> = {}
  for (const { fonts } of slideLooks) {
    for (const { family } of Object.values(fonts)) {
      if (Object.hasOwn(notices, family)) continue
      const path = family === 'Inter'
        ? 'node_modules/@open-pencil/core/assets/Inter-OFL.txt'
        : join('public/fonts', dirname(fontCatalogue[family][0].file), 'OFL.txt')
      notices[family] = readFileSync(join(root, path), 'utf8')
    }
  }

  return slideLooks.map(look => {
    const { folder, files, missingFiles } = buildSlideTheme(look, notices)
    for (const [path, contents] of Object.entries(files)) {
      writeFileAtomically(join(outDir, folder, path), contents)
    }
    return { slug: look.slug, folder, missingFiles }
  })
}

if (import.meta.main) {
  const outDir = process.argv[2]
  if (!outDir) {
    console.error('Usage: node scripts/export-slide-themes.ts <outDir>')
    process.exit(1)
  }
  const themes = await exportSlideThemes(process.cwd(), outDir)
  for (const { folder } of themes) console.log(folder)
  const missing = new Set(themes.flatMap(theme => theme.missingFiles))
  console.error(`Not ready for Write: ${missing.size} font files (woff2) are missing from every theme; see part 32-write-slide-themes-2.`)
  for (const path of missing) console.error(path)
}
