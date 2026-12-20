// Rule: only src/engine/ imports the engine, so an OpenPencil upgrade touches one folder (docs/gate0.md › Check 4).
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

test('only src/engine imports @open-pencil packages', () => {
  const root = fileURLToPath(new URL('../..', import.meta.url))
  const files = globSync(['*.{ts,js}', '{src,gate0,tests,scripts}/**/*.{ts,js,vue}'], { cwd: root, exclude: ['src/engine/**'] })
  const engineImport = /\b(?:from|import|require)\s*\(?\s*['"]@open-pencil\//
  expect(files.filter((name) => engineImport.test(readFileSync(join(root, name), 'utf8')))).toEqual([])
})
