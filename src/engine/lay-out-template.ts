import { platformSizes, type PlatformSizeId } from '@hubnx/web-parts/platform-sizes'
import { FigmaAPI } from '@open-pencil/core/figma-api'
import { headlessRenderer, headlessRenderNodes } from '@open-pencil/core/io/formats/raster'
import { computeAllLayouts, installTextMeasurer } from '@open-pencil/core/layout'
import { installTextInkMeasurer, prepareGraphFonts } from '@open-pencil/core/text'
import { SceneGraph, type SceneNode } from '@open-pencil/scene-graph'
import { resizeScript } from '../../gate0/resize-script.ts'
import { useLocalFonts } from './node-fonts.ts'
import { templateTree } from './template-tree.ts'
import { loadTemplateIntoGraph, REFLOW_OPTIONAL_KEY, renderJSX } from './templates.ts'

useLocalFonts()
const renderer = await headlessRenderer()
installTextMeasurer((node, maxWidth) => renderer.measureTextNode(node, maxWidth))
installTextInkMeasurer((node) => renderer.measureTextInk(node))

/**
 * For the tests, in Node. A template as the app places it, laid out in the site's own fonts: every line of its text,
 * whether a small copy may drop that line (its own mark or that of a frame around it), and every layer that runs over
 * 1 px out of its frame.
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

/** Run Gate 0 on the original JSX, before the editor moves the resize marks out of the layer names. */
export async function resizeTemplate(source: string, target: PlatformSizeId | { width: number; height: number }) {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]!
  await renderJSX(graph, source, { parentId: page.id })
  const figma = new FigmaAPI(graph, { renderer: () => renderer })
  figma.exportImage = (ids, options) => headlessRenderNodes(graph, page.id, ids, options)
  const script = typeof target === 'string'
    ? resizeScript(platformSizes.filter(size => size.id === target))
    : resizeScript([{ id: 'custom', shape: 'rectangle', kind: 'ad', ...target, safe: { x: 0, y: 0, ...target } }])
  const run = new Function('figma', `return (async () => {\n${script}\n})()`)
  const { report } = await run(figma)
  const row = graph.getChildren(page.id).at(-1)!
  const copy = graph.getChildren(row.id)[0]!
  const layers = new Map(graph.flattenTree(copy.id).map(({ node }) => [node.name, node]))
  return { graph, root: copy, layers, spills: report[0].spills as string[], hidden: report[0].hidden as string[] }
}

export function wordWidth(node: SceneNode, text: string) {
  return renderer.measureTextNode({ ...node, text, textAutoResize: 'WIDTH_AND_HEIGHT' })!.width
}
