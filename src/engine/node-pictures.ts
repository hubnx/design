// The pictures of the site itself, drawn in Node: the icon files and what a shared link shows.
import { createHash } from 'node:crypto'
import { headlessRenderNodes, type RasterExportFormat } from '@open-pencil/core/io/formats/raster'
import { createSVGNodes } from '@open-pencil/core/io/formats/svg'
import { prepareGraphFonts } from '@open-pencil/core/text'
import { SceneGraph, type Fill } from '@open-pencil/scene-graph'
import { parseColor } from '@open-pencil/scene-graph/color'
import { stillFramePaint } from '@open-pencil/scene-graph/paints'
import { useLocalFonts } from './node-fonts.ts'

useLocalFonts()

const paint = (color: string): Fill => ({ type: 'SOLID', color: parseColor(color), opacity: 1, visible: true })

function canvas(width: number, height: number, ground: string) {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]!.id
  const frame = graph.createNode('FRAME', page, { width, height, clipsContent: true, fills: [paint(ground)] }).id
  const draw = async (format: RasterExportFormat) => {
    const { issues } = await prepareGraphFonts(graph, [frame])
    const bytes = await headlessRenderNodes(graph, page, [frame], { format, quality: 85, useAbsoluteBounds: true })
    if (!bytes || issues.length) throw new Error('design.site_picture.failed')
    return bytes
  }
  return { graph, frame, draw }
}

/** The icon as a full square, because iOS and hubnx.com round its corners themselves. */
export function renderIcon(svg: string, size: number) {
  const { graph, frame, draw } = canvas(size, size, '#b4470a')
  // The tile is 56 of the picture's 64 units. Grown to the edges, its round corners vanish in a ground of its colour.
  createSVGNodes(graph, frame, svg, {
    x: -size / 14, y: -size / 14, fit: { width: size * 8 / 7, height: size * 8 / 7 }, transparentFrame: true,
  })
  return draw('PNG')
}

export const SHARE_SIZE = { width: 1200, height: 630 }

type SharePicture = { icon: string; title: string; line: string; pictures: Uint8Array[]; columns: number; ratio: number }

/** The page's words above its first templates, in rows that the bottom edge cuts off. */
export function renderSharePicture({ icon, title, line, pictures, columns, ratio }: SharePicture) {
  const { graph, frame, draw } = canvas(SHARE_SIZE.width, SHARE_SIZE.height, '#fff0e6')
  const left = 64
  const inner = SHARE_SIZE.width - 2 * left
  const write = (text: string, x: number, y: number, fontSize: number, fontWeight: number, color: string) =>
    graph.createNode('TEXT', frame, {
      text, x, y, width: inner, height: fontSize * 1.5, fontFamily: 'DM Sans', fontSize, fontWeight, fills: [paint(color)], textAutoResize: 'NONE',
    })
  createSVGNodes(graph, frame, icon, { x: left - 4, y: 40, fit: { width: 64, height: 64 }, transparentFrame: true })
  write('hubnx Design', left + 72, 50, 32, 600, '#0a0a0a')
  write(title, left, 120, 72, 700, '#0a0a0a')
  write(line, left, 220, 32, 500, '#5c3a22')
  const gap = 20
  const width = (inner - gap * (columns - 1)) / columns
  const height = width / ratio
  for (const [index, bytes] of pictures.entries()) {
    // The renderer keeps pictures by this name from one drawing to the next.
    const imageHash = createHash('sha256').update(bytes).digest('hex')
    graph.images.set(imageHash, bytes)
    graph.createNode('RECTANGLE', frame, {
      x: left + (index % columns) * (width + gap), y: 292 + Math.floor(index / columns) * (height + gap), width, height, cornerRadius: 10,
      fills: [paint('#ffffff'), { ...stillFramePaint(imageHash), imageScaleMode: 'FIT' }],
    })
  }
  return draw('JPG')
}
