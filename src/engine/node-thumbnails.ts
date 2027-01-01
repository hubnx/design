import { readFileSync } from 'node:fs'
import { exportBounds, headlessRenderer, headlessRenderNodes } from '@open-pencil/core/io/formats/raster'
import { computeAllLayouts, installTextMeasurer } from '@open-pencil/core/layout'
import { installTextInkMeasurer, prepareGraphFonts } from '@open-pencil/core/text'
import { SceneGraph } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { pictureUrl } from '../templates/paths.ts'
import { useLocalFonts } from './node-fonts.ts'
import { templateTree } from './template-tree.ts'
import { loadTemplateIntoGraph } from './templates.ts'

useLocalFonts()
const renderer = await headlessRenderer()
installTextMeasurer((node, maxWidth) => renderer.measureTextNode(node, maxWidth))
installTextInkMeasurer((node) => renderer.measureTextInk(node))

const readPicture = async (name: string) => readFileSync('public' + pictureUrl(name))

export async function renderTemplateThumbnail(source: string, pictures?: Record<string, string>) {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]!
  const roots = await loadTemplateIntoGraph(graph, page.id, templateTree(source), { pictures, readPicture })
  const root = graph.getNode(roots[0]!.id)!
  const ids = [root.id]
  const { changed, issues } = await prepareGraphFonts(graph, ids)
  if (issues.length) throw new Error(`Missing fonts for ${root.name}: ${issues.map((face) => face.family).join(', ')}`)
  if (changed) computeAllLayouts(graph, page.id)
  const bounds = exportBounds(graph, ids, true)
  const longest = bounds ? Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) : 0
  if (!(longest > 0)) throw new Error(`Could not render thumbnail for ${root.name}`)
  const render = (format: 'WEBP' | 'PNG' | 'JPG', limit: number, maxScale: number) => {
    let scale = Math.min(maxScale, limit / longest)
    if (Math.ceil(longest * scale) > limit) scale *= 1 - Number.EPSILON
    return headlessRenderNodes(graph, page.id, ids, { scale, format, quality: 82, useAbsoluteBounds: true })
  }
  const thumbnail = await render('WEBP', 480, 1) ?? await render('PNG', 480, 1)
  // JPEG has no alpha channel. Supply the paper under any transparent fills.
  graph.updateNode(root.id, { fills: [colorToFill('#ffffff'), ...root.fills] })
  const picture = await render('JPG', 1200, 2)
  if (!thumbnail || !picture) throw new Error(`Could not render previews for ${root.name}`)
  return { thumbnail, picture }
}
