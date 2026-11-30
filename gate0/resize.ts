// Gate 0, check 5: runs gate0/resize-eval.js on a document holding the templates, then writes one contact
// sheet per template and the report. Run: pnpm exec node gate0/resize.ts <templates.fig> <output folder>
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const [document, outputFolder] = process.argv.slice(2)
if (!document || !outputFolder) throw new Error('usage: resize.ts <templates.fig> <output folder>')
mkdirSync(outputFolder, { recursive: true })
const output = execFileSync('pnpm', ['exec', 'openpencil', 'eval', document, '--stdin', '--json', '-o', join(outputFolder, 'resized.fig')], {
  input: readFileSync(new URL('./resize-eval.js', import.meta.url)), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 600_000,
})
const { report, sheets } = JSON.parse(output.slice(output.indexOf('{')))
for (const [name, base64] of Object.entries(sheets as Record<string, string>)) writeFileSync(join(outputFolder, `${name.replaceAll(' ', '-').toLowerCase()}.png`), Buffer.from(base64, 'base64'))
writeFileSync(join(outputFolder, 'report.json'), JSON.stringify(report, null, 2))
for (const line of report) console.log(`${line.template} · ${line.size} ${line.width}×${line.height}: k ${line.k}, shrinks ${line.shrinks}, ${line.spills.length ? line.spills.join('; ') : 'fits'} (${line.ms} ms)`)
