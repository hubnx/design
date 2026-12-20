import { readFileSync } from 'node:fs'
import { SceneGraph } from '@open-pencil/scene-graph'
import { expect, test } from 'vitest'
import { useLocalFonts } from './node-fonts.ts'
import { loadTemplateIntoGraph } from './templates.ts'

useLocalFonts()

test.each([
  { file: 'bake-sale-flyer', width: 816, height: 1056, flip: 'Middle', optional: ['Kicker', 'Subhead', 'Picture', 'Note'] },
  { file: 'video-thumbnail', width: 1280, height: 720, flip: 'Video thumbnail', optional: [] },
  { file: 'webinar-post', width: 1080, height: 1080, flip: 'Body', optional: ['Subhead', 'Speaker role'] },
])('$file keeps size and reflow order without exposing marks', async ({ file, width, height, flip, optional }) => {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]!
  const source = readFileSync(`templates/${file}.jsx`, 'utf8')
  const [root] = await loadTemplateIntoGraph(graph, page.id, source, { x: 24 })
  expect(graph.getNode(root!.id)).toMatchObject({ width, height, x: 24 })
  const nodes = graph.flattenTree(page.id).map(({ node }) => node)
  for (const node of nodes) expect(node.name).not.toMatch(/[⇄?\s]$/)
  const entries = nodes.flatMap(({ name, pluginData }) =>
    pluginData.filter(({ pluginId }) => pluginId === 'hubnx-design').map(({ key, value }) => ({ name, key, value })))
  expect(entries.filter(({ key }) => key === 'reflow-flip')).toEqual([{ name: flip, key: 'reflow-flip', value: '1' }])
  expect(entries.filter(({ key }) => key === 'reflow-optional')).toEqual(
    optional.map((name, index) => ({ name, key: 'reflow-optional', value: String(index) })))
})

test('a second placement leaves existing names alone and starts its own optional order', async () => {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]!
  const existing = graph.createNode('FRAME', page.id, { name: 'Keep?' })
  for (let i = 0; i < 2; i++) {
    const [root] = await loadTemplateIntoGraph(graph, page.id, '<Frame name="Both ⇄ ?" w={80} h={60} />')
    expect(root!.name).toBe('Both')
    expect(graph.getNode(root!.id)?.pluginData.map(({ value }) => value)).toEqual(['1', '0'])
  }
  expect(existing.name).toBe('Keep?')
})
