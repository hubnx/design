import { globSync, readFileSync, readdirSync } from 'node:fs'
import { expect, test } from 'vitest'
import { templateName } from '../engine/template-source.ts'
import { templateTree, type TemplateTree } from '../engine/template-tree.ts'
import { templatePath } from './paths.ts'

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
const slots: Record<string, Record<string, string>> = read('templates/pictures.json')
const files = readdirSync('public/pictures').map((file) => file.replace(/\.jpg$/, '')).sort()

function layerNames({ props, children }: TemplateTree): string[] {
  const below = children.flatMap((child) => typeof child === 'string' ? [] : layerNames(child))
  return [templateName(String(props.name ?? '')), ...below]
}

test('each photo has one layer to go in, and no file is left without a template', () => {
  const sources = Object.fromEntries(globSync('**/*.jsx', { cwd: 'templates' }).map((file) => [templatePath(file).id, 'templates/' + file]))
  for (const [id, layers] of Object.entries(slots)) {
    const names = layerNames(templateTree(readFileSync(sources[id]!, 'utf8')))
    for (const layer of Object.keys(layers)) expect(names.filter((name) => name === layer), `${id} › ${layer}`).toHaveLength(1)
  }
  expect([...new Set(Object.values(slots).flatMap((layers) => Object.values(layers)))].sort()).toEqual(files)
})

test('each photo is a small JPEG with its CC0 credit', () => {
  const credits: Record<string, unknown> = read('licenses/pictures.json')
  expect(Object.keys(credits).sort()).toEqual(files)
  for (const name of files) {
    expect(credits[name], name).toEqual({
      title: expect.stringMatching(/\S/), author: expect.stringMatching(/\S/), licence: 'CC0-1.0',
      page: expect.stringMatching(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:\S+$/), read: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
    })
    const bytes = readFileSync(`public/pictures/${name}.jpg`)
    expect([...bytes.subarray(0, 3)], name).toEqual([0xff, 0xd8, 0xff])
    // One template opens with up to three of them, on a phone too.
    expect(bytes.length, name).toBeLessThan(200 * 1024)
  }
})
