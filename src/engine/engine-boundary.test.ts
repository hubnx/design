// Rule: only src/engine/ imports the engine, so an OpenPencil upgrade touches one folder (docs/gate0.md › Check 4).
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { expect, test } from 'vitest'

const sourceRoot = new URL('..', import.meta.url).pathname
const files = (readdirSync(sourceRoot, { recursive: true }) as string[]).filter((name) => /\.(ts|vue)$/.test(name))

test('only src/engine imports @open-pencil packages', () => {
  const outside = files.filter((name) => !name.startsWith('engine/') && /(from|import)\s*['"]@open-pencil\//.test(readFileSync(join(sourceRoot, name), 'utf8')))
  expect(outside.map((name) => relative(sourceRoot, join(sourceRoot, name)))).toEqual([])
})
