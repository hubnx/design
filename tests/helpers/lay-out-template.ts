import { headlessRenderer } from '@open-pencil/core/io/formats/raster'
import { computeAllLayouts, installTextMeasurer } from '@open-pencil/core/layout'
import { installTextInkMeasurer, prepareGraphFonts } from '@open-pencil/core/text'
import { SceneGraph } from '@open-pencil/scene-graph'
import { useLocalFonts } from '../../src/engine/node-fonts.ts'
import { templateTree } from '../../src/engine/template-tree.ts'
import { loadTemplateIntoGraph, REFLOW_OPTIONAL_KEY } from '../../src/engine/templates.ts'

useLocalFonts()
const renderer = await headlessRenderer()
installTextMeasurer((node, maxWidth) => renderer.measureTextNode(node, maxWidth))
installTextInkMeasurer((node) => renderer.measureTextInk(node))

/**
 * A template as the app places it, laid out in the site's own fonts: every line of its text, whether a small copy may
 * drop that line (its own mark or that of a frame around it), and every layer that runs over 1 px out of its frame.
 */
export async function layOutTemplate(source: string) {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]!
  const [placed] = await loadTemplateIntoGraph(graph, page.id, templateTree(source))
  const { changed, issues } = await prepareGraphFonts(graph, [placed!.id])
  if (issues.length) throw new Error(`Missing fonts: ${issues.map(({ family }) => family).join(', ')}`)
  if (changed) computeAllLayouts(graph, page.id)

  const root = graph.getNode(placed!.id)!
  const lines: { layer: string; text: string; drops: boolean }[] = []
  const spills: string[] = []
  const optional = new Set<string>()
  function read(node: typeof root, inOptional: boolean) {
    const drops = inOptional || node.pluginData.some(({ key }) => key === REFLOW_OPTIONAL_KEY)
    if (drops) optional.add(node.id)
    if (node.type === 'TEXT') lines.push({ layer: node.name, text: node.text.replace(/\s+/g, ' ').trim(), drops })
    for (const child of graph.getChildren(node.id)) {
      const out = Math.max(-child.x, -child.y, child.x + child.width - node.width, child.y + child.height - node.height)
      if (out > 1) spills.push(`${child.name} runs ${Math.round(out)} px out of ${node.name}`)
      read(child, drops)
    }
  }
  read(root, false)
  return { graph, root, optional, lines, spills }
}
