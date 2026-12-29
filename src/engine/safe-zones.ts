import { platformSizes, type Rectangle as Rect } from '@hubnx/web-parts/platform-sizes'
import type { Editor } from '@open-pencil/core'
import { platformNames } from '../platform-names.ts'

export type SafeZoneChoice = {
  id: string
  label: string
  circle: boolean
  source: { host: string; checked: string; official: boolean }
}
export type SafeZoneShape = { frame: Rect; covered: Rect[]; circle: Rect | null }

const zones = platformSizes
  .filter(size => !size.retired && (size.covered.length || size.shape === 'circle'))
  .map(size => {
    const { url, checked, official } = size.source
    const choice: SafeZoneChoice = {
      id: size.id,
      label: `${platformNames[size.platform]}: ${size.name}`,
      circle: size.shape === 'circle',
      source: { host: new URL(url).hostname, checked, official },
    }
    return { size, choice }
  })

function designFrame({ graph, state }: Editor) {
  const frames = graph.getChildren(state.currentPageId).filter(node => node.type === 'FRAME')
  return frames.length === 1 ? frames[0] : null
}

function matches(frame: Rect, size: Pick<Rect, 'width' | 'height'>) {
  return Math.abs(frame.width / frame.height / (size.width / size.height) - 1) <= 0.02
}

export function safeZoneChoices(editor: Editor): SafeZoneChoice[] {
  const frame = designFrame(editor)
  return frame ? zones.filter(({ size }) => matches(frame, size)).map(zone => zone.choice) : []
}

export function safeZoneShape(editor: Editor, id: string): SafeZoneShape | null {
  const design = designFrame(editor)
  const size = zones.find(zone => zone.size.id === id)?.size
  if (!design || !size || !matches(design, size)) return null

  const { x, y } = editor.graph.getAbsolutePosition(design.id)
  const { width, height } = design
  const frame = { x, y, width, height }
  if (size.shape === 'circle') {
    const side = Math.min(width, height)
    const circle = { x: x + (width - side) / 2, y: y + (height - side) / 2, width: side, height: side }
    return { frame, covered: [], circle }
  }

  const scaleX = width / size.width
  const scaleY = height / size.height
  const covered = size.covered.map(rect => ({
    x: x + rect.x * scaleX, y: y + rect.y * scaleY,
    width: rect.width * scaleX, height: rect.height * scaleY,
  }))
  return { frame, covered, circle: null }
}
