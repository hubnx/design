import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { slideLooks } from '../src/theme-export/slide-looks.ts'
import { exportSlideThemes } from './export-slide-themes.ts'

test('ten folders contain the same manifest and notice bytes on each export', async ({ onTestFinished }) => {
  const out = mkdtempSync(join(tmpdir(), 'design-themes-'))
  onTestFinished(() => rmSync(out, { recursive: true }))
  const results = await exportSlideThemes(process.cwd(), out)
  expect(results).toHaveLength(10)
  expect(readdirSync(out).sort()).toEqual(slideLooks.map(look => look.slug + '.hubnx-theme').sort())
  const first = new Map<string, Buffer>()
  for (const { slug, folder, missingFiles } of results) {
    expect(folder).toBe(slug + '.hubnx-theme')
    expect(missingFiles.length).toBeGreaterThan(0)
    const dir = join(out, folder)
    expect(readdirSync(dir).sort()).toEqual(['fonts', 'theme.json'])
    const manifest = readFileSync(join(dir, 'theme.json'))
    first.set(join(dir, 'theme.json'), manifest)
    const { fonts, name } = JSON.parse(manifest.toString())
    expect(name).toBe(slideLooks.find(look => look.slug === slug)!.name)
    const paths = Array.from(new Set<string>([fonts.heading.file, fonts.body.file]))
    expect(missingFiles).toEqual(paths)
    const notices = paths.map(path => path.replace('.woff2', '-OFL.txt'))
    expect(readdirSync(join(dir, 'fonts')).map(file => 'fonts/' + file).sort()).toEqual(notices.sort())
    for (const file of notices) first.set(join(dir, file), readFileSync(join(dir, file)))
  }
  expect(first.get(join(out, 'plum.hubnx-theme/fonts/Lora-OFL.txt'))).toEqual(readFileSync('public/fonts/lora/OFL.txt'))
  expect(first.get(join(out, 'cloud-blue.hubnx-theme/fonts/Inter-OFL.txt'))).toEqual(
    readFileSync('node_modules/@open-pencil/core/assets/Inter-OFL.txt'),
  )
  expect(await exportSlideThemes(process.cwd(), out)).toEqual(results)
  for (const [file, bytes] of first) expect(readFileSync(file), file).toEqual(bytes)
})

const command = 'scripts/export-slide-themes.ts'

test('the command requires an output directory', () => {
  const result = spawnSync(process.execPath, [command], { encoding: 'utf8' })
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('<outDir>')
})

test('the command lists the themes on stdout and each missing font once on stderr', ({ onTestFinished }) => {
  const out = mkdtempSync(join(tmpdir(), 'design-themes-cli-'))
  onTestFinished(() => rmSync(out, { recursive: true }))
  const result = spawnSync(process.execPath, [command, out], { encoding: 'utf8' })
  expect(result.status).toBe(0)
  expect(result.stdout.trim().split('\n').sort()).toEqual(readdirSync(out).sort())
  const [warning, ...paths] = result.stderr.trim().split('\n')
  expect(warning).toBe('Not ready for Write: 9 font files (woff2) are missing from every theme; see part 32-write-slide-themes-2.')
  expect(paths).toHaveLength(9)
  expect(new Set(paths).size).toBe(9)
  for (const path of paths) expect(path).toMatch(/^fonts\/\w+\.woff2$/)
})
