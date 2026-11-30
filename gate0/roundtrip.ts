// Gate 0, check 6 (plans/2026-11-20 hubnx Design.md › The engine): does a `.fig` survive OpenPencil's
// read → write → read? For each file: render page 1, write it back as `.fig`, render that, and compare
// the two renders pixel by pixel. Also times SVG and PDF export and keeps them for a look by eye.
// The files are outside test files kept in local/ (never committed: their licences are unknown).
// Run: pnpm exec node gate0/roundtrip.ts <folder of .fig files> <output folder>
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { join, basename } from 'node:path'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'

const [inputFolder, outputFolder] = process.argv.slice(2)
if (!inputFolder || !outputFolder) throw new Error('usage: roundtrip.ts <figs folder> <output folder>')
mkdirSync(outputFolder, { recursive: true })

function openpencil(args: string[]): { ms: number; ok: boolean; log: string } {
  const start = performance.now()
  try {
    const log = execFileSync('pnpm', ['exec', 'openpencil', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 240_000 })
    return { ms: Math.round(performance.now() - start), ok: true, log: log.slice(-400) }
  } catch (error) {
    const failure = error as { stderr?: string; stdout?: string; message: string }
    return { ms: Math.round(performance.now() - start), ok: false, log: (failure.stderr || failure.stdout || failure.message).slice(-600) }
  }
}

function compare(first: string, second: string): { differentPixels: number; share: number; sizeMatches: boolean } | null {
  if (!existsSync(first) || !existsSync(second)) return null
  const a = PNG.sync.read(readFileSync(first))
  const b = PNG.sync.read(readFileSync(second))
  if (a.width !== b.width || a.height !== b.height) return { differentPixels: -1, share: 1, sizeMatches: false }
  const diff = new PNG({ width: a.width, height: a.height })
  const differentPixels = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.1 })
  writeFileSync(second.replace(/\.png$/, '.diff.png'), PNG.sync.write(diff))
  return { differentPixels, share: differentPixels / (a.width * a.height), sizeMatches: true }
}

const results = []
for (const file of readdirSync(inputFolder).filter((name) => name.endsWith('.fig')).sort()) {
  const source = join(inputFolder, file)
  const name = basename(file, '.fig')
  const out = (suffix: string) => join(outputFolder, `${name}${suffix}`)
  const info = openpencil(['info', source])
  const fonts = openpencil(['fonts', source])
  const original = openpencil(['export', source, '-f', 'png', '-o', out('.original.png')])
  const written = openpencil(['export', source, '-f', 'fig', '-o', out('.roundtrip.fig')])
  const reread = written.ok ? openpencil(['export', out('.roundtrip.fig'), '-f', 'png', '-o', out('.roundtrip.png')]) : null
  const svg = openpencil(['export', source, '-f', 'svg', '-o', out('.svg')])
  const pdf = openpencil(['export', source, '-f', 'pdf', '-o', out('.pdf')])
  const result = {
    file,
    bytes: statSync(source).size,
    info: info.ok ? info.log.trim() : `FAILED: ${info.log}`,
    fonts: fonts.log.trim().slice(-300),
    renderMs: original.ms, renderOk: original.ok, renderLog: original.ok ? '' : original.log,
    writeFigOk: written.ok, writeFigLog: written.ok ? '' : written.log,
    rereadOk: reread?.ok ?? false,
    pixels: compare(out('.original.png'), out('.roundtrip.png')),
    svgOk: svg.ok, svgMs: svg.ms, svgBytes: existsSync(out('.svg')) ? statSync(out('.svg')).size : 0,
    pdfOk: pdf.ok, pdfMs: pdf.ms, pdfBytes: existsSync(out('.pdf')) ? statSync(out('.pdf')).size : 0,
  }
  results.push(result)
  console.log(JSON.stringify({ file, renderOk: result.renderOk, writeFigOk: result.writeFigOk, pixels: result.pixels, svgOk: result.svgOk, pdfOk: result.pdfOk }))
}
writeFileSync(join(outputFolder, 'results.json'), JSON.stringify(results, null, 2))
