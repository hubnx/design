import { readFileSync } from 'node:fs'
import { headlessRenderer, headlessRenderNodes } from '@open-pencil/core/io/formats/raster'
import { computeAllLayouts, installTextMeasurer } from '@open-pencil/core/layout'
import { installTextInkMeasurer, prepareGraphFonts } from '@open-pencil/core/text'
import { SceneGraph } from '@open-pencil/scene-graph'
import { pictureUrl } from '../templates/paths.ts'
import { useLocalFonts } from './node-fonts.ts'
import { templateTree } from './template-tree.ts'
import { loadTemplateIntoGraph } from './templates.ts'

useLocalFonts()
const renderer = await headlessRenderer()
installTextMeasurer((node, maxWidth) => renderer.measureTextNode(node, maxWidth))
installTextInkMeasurer((node) => renderer.measureTextInk(node))

const readPicture = async (name: string) => readFileSync('public' + pictureUrl(name))

export async function renderTemplateThumbnail(source: string, pictures?: Record<string, string>): Promise<Uint8Array> {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]!
  const roots = await loadTemplateIntoGraph(graph, page.id, templateTree(source), { pictures, readPicture })
  const root = graph.getNode(roots[0]!.id)!
  const ids = [root.id]
  const { changed, issues } = await prepareGraphFonts(graph, ids)
  if (issues.length) throw new Error(`Missing fonts for ${root.name}: ${issues.map((face) => face.family).join(', ')}`)
  if (changed) computeAllLayouts(graph, page.id)
  const scale = Math.min(1, 480 / Math.max(root.width, root.height))
  const render = (format: 'WEBP' | 'PNG') =>
    headlessRenderNodes(graph, page.id, ids, { scale, format, quality: 82, useAbsoluteBounds: true })
  const bytes = await render('WEBP') ?? await render('PNG')
  if (!bytes) throw new Error(`Could not render thumbnail for ${root.name}`)
  return bytes
}
