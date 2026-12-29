import { build, type Plugin, type Rolldown } from 'vite'
import { expect, test } from 'vitest'
import { browserImportsPlugin } from './browser-imports-plugin.ts'

const built = async (input: string, ...plugins: Plugin[]) => {
  const { output } = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [...plugins, browserImportsPlugin()],
    build: { write: false, rolldownOptions: { input, preserveEntrySignatures: 'strict' } },
  }) as Rolldown.RolldownOutput
  return output.filter((file) => file.type === 'chunk')
}

/** One small file that stands for a page's script. */
const script = (code: string): Plugin => ({
  name: 'script',
  resolveId: (id) => id === 'script' ? '\0script' : undefined,
  load: (id) => id === '\0script' ? code : undefined,
})

test('a build that would ask the browser for a package by its name stops and says which', async () => {
  const code = `export const set = () => import('@iconify-json/lucide/icons.json', { with: { type: 'json' } })`
  await expect(built('script', script(code))).rejects.toThrow('imports @iconify-json/lucide/icons.json by name')
})

test('an import of a file that is built along passes', async () => {
  const chunks = await built('script', script(`export const set = () => import('@iconify-json/lucide/icons.json')`))
  expect(chunks).toHaveLength(2)
  expect(chunks[0]!.code).toContain(chunks[1]!.fileName.split('/').at(-1))
})

test('the built app asks for its icons by a file’s address', async () => {
  const chunks = await built('src/engine/icons.ts')
  const icons = chunks.find((chunk) => chunk.code.includes('ice-cream-cone'))!
  const app = chunks.find((chunk) => chunk.isEntry)!
  expect(app.code).toContain(`import(\`./${icons.fileName.split('/').at(-1)}\`)`)
})
