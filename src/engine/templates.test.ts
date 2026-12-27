import { readFileSync } from 'node:fs'
import { SceneGraph } from '@open-pencil/scene-graph'
import { expect, test, vi } from 'vitest'
import { useLocalFonts } from './node-fonts.ts'
import { templateTree } from './template-tree.ts'
import { loadTemplateIntoGraph, renderJSX } from './templates.ts'

useLocalFonts()

test.each([
  { file: 'bake-sale-flyer', width: 816, height: 1056, flip: 'Middle', optional: ['Kicker', 'Subhead', 'Picture', 'Note'] },
  { file: 'video-thumbnail', width: 1280, height: 720, flip: 'Video thumbnail', optional: [] },
  { file: 'webinar-post', width: 1080, height: 1080, flip: 'Body', optional: ['Subhead', 'Speaker role'] },
])('$file keeps size and reflow order without exposing marks', async ({ file, width, height, flip, optional }) => {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]!
  const source = readFileSync(`templates/${file}.jsx`, 'utf8')
  const [root] = await loadTemplateIntoGraph(graph, page.id, templateTree(source), { x: 24 })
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
  const tree = templateTree('<Frame name="Both ⇄ ?" w={80} h={60} />')
  for (let i = 0; i < 2; i++) {
    const [root] = await loadTemplateIntoGraph(graph, page.id, tree)
    expect(root!.name).toBe('Both')
    expect(graph.getNode(root!.id)?.pluginData.map(({ value }) => value)).toEqual(['1', '0'])
  }
  expect(existing.name).toBe('Keep?')
})

test('a photo lies over its layer\'s gradient, and one that can\'t be had leaves the gradient alone', async ({ onTestFinished }) => {
  const photo = readFileSync('public/pictures/fluffy-cat.jpg')
  vi.stubGlobal('fetch', async (path: string) => path === '/pictures/fluffy-cat.jpg' ? new Response(photo) : new Response('', { status: 404 }))
  const report = vi.spyOn(console, 'error').mockImplementation(() => {})
  onTestFinished(() => { vi.unstubAllGlobals(); report.mockRestore() })
  const tree = templateTree(`<Frame name="Pets" w={300} h={200}>
    <Rectangle name="Cat photo ?" w={90} h={90} bg="#ffcc00" />
    <Rectangle name="Dog photo" w={90} h={90} bg="#00ccff" />
  </Frame>`)
  const graph = new SceneGraph()
  const [root] = await loadTemplateIntoGraph(graph, graph.getPages()[0]!.id, tree, {
    pictures: { 'Cat photo': 'fluffy-cat', 'Dog photo': 'gone' },
  })
  const [cat, dog] = graph.getChildren(root!.id)
  expect(cat).toMatchObject({ name: 'Cat photo', fills: [{ type: 'SOLID' }, { type: 'IMAGE', imageScaleMode: 'FILL' }] })
  expect(Buffer.from(graph.images.get(cat!.fills[1]!.imageHash!)!)).toEqual(photo)
  expect(dog!.fills).toMatchObject([{ type: 'SOLID' }])
  expect(graph.images.size).toBe(1)
  expect(report).toHaveBeenCalledWith('design.template.picture_failed', 'gone', 404)
})

test('a template places without turning text into code, as the site\'s content policy requires', async () => {
  // script-src 'self' 'wasm-unsafe-eval' (infra/site.yaml) makes `new Function` and `eval` throw in the browser.
  const source = readFileSync('templates/bake-sale-flyer.jsx', 'utf8')
  const tree = templateTree(source)
  const graph = new SceneGraph()
  const page = graph.getPages()[0]!
  const refuse = () => { throw new EvalError('Code generation from strings disallowed') }
  vi.stubGlobal('Function', new Proxy(Function, { construct: refuse, apply: refuse }))
  vi.stubGlobal('eval', refuse)
  try {
    await expect(renderJSX(graph, source, { parentId: page.id })).rejects.toThrow(EvalError)
    await expect(loadTemplateIntoGraph(graph, page.id, tree)).resolves.toHaveLength(1)
  } finally {
    vi.unstubAllGlobals()
  }
})
