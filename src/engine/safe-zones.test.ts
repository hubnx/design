import { expect, onTestFinished, test } from 'vitest'
import { createDesignEditor, safeZoneChoices, safeZoneShape } from './index.ts'

function emptyEditor() {
  const { editor } = createDesignEditor()
  onTestFinished(() => editor.dispose())
  return editor
}

function design(width: number, height: number, x = 0, y = 0) {
  const editor = emptyEditor()
  const frame = editor.graph.createNode('FRAME', editor.state.currentPageId, { name: 'Design', x, y, width, height })
  return { editor, frame, ids: () => safeZoneChoices(editor).map(choice => choice.id) }
}

test('a square offers only the cropped Instagram post and six profile circles in platform order', () => {
  const { editor } = design(1080, 1080)
  const choices = safeZoneChoices(editor)
  expect(choices.map(choice => choice.id)).toEqual([
    'instagram.post-1x1', 'instagram.profile', 'facebook.profile', 'youtube.profile',
    'x.profile', 'linkedin.profile', 'tiktok.profile',
  ])
  expect(choices[0]).toMatchObject({ circle: false, label: 'Instagram: Post, square' })
  expect(choices.slice(1).every(choice => choice.circle)).toBe(true)
  expect(choices.map(choice => choice.label.split(':')[0])).toEqual([
    'Instagram', 'Instagram', 'Facebook', 'YouTube', 'X', 'LinkedIn', 'TikTok',
  ])
})

test('stories and widescreen designs match by ratio across pixel sizes', () => {
  expect(design(1080, 1920).ids()).toEqual(['instagram.story', 'tiktok.post', 'facebook.story'])
  expect(design(1280, 720).ids()).toEqual(['youtube.thumbnail', 'youtube.banner'])
  expect(design(1000, 1100).ids()).toEqual([])
})

test('a resize within two percent keeps the choice and a larger change drops it', () => {
  const { editor, frame, ids } = design(1080, 1100)
  expect(ids()).toContain('instagram.post-1x1')
  expect(safeZoneShape(editor, 'instagram.post-1x1')?.covered[0]).toMatchObject({ width: 135, height: 1100 })
  editor.graph.updateNode(frame.id, { height: 1200 })
  expect(ids()).not.toContain('instagram.post-1x1')
  expect(safeZoneShape(editor, 'instagram.post-1x1')).toBeNull()
})

test('only one top-level frame identifies the design, regardless of text and nested frames', () => {
  const editor = emptyEditor()
  const { graph, state } = editor
  expect(safeZoneChoices(editor)).toEqual([])
  graph.createNode('TEXT', state.currentPageId, { text: 'Title', width: 800, height: 800 })
  expect(safeZoneChoices(editor)).toEqual([])
  const frame = graph.createNode('FRAME', state.currentPageId, { width: 800, height: 800 })
  graph.createNode('FRAME', frame.id, { width: 200, height: 200 })
  expect(safeZoneChoices(editor)).toHaveLength(7)
  graph.createNode('FRAME', state.currentPageId, { width: 400, height: 300 })
  expect(safeZoneChoices(editor)).toEqual([])
  expect(safeZoneShape(editor, 'instagram.profile')).toBeNull()
})

test('covered bands scale into the frame at its absolute position', () => {
  const { editor } = design(540, 540, 100, 50)
  expect(safeZoneShape(editor, 'instagram.post-1x1')).toEqual({
    frame: { x: 100, y: 50, width: 540, height: 540 },
    covered: [
      { x: 100, y: 50, width: 67.5, height: 540 },
      { x: 572.5, y: 50, width: 67.5, height: 540 },
    ],
    circle: null,
  })
  for (const id of ['x.post-square', 'linkedin.logo', 'instagram.post-4x5', 'unknown']) {
    expect(safeZoneShape(editor, id)).toBeNull()
  }
})

test('profiles use the centred inscribed circle and disappear at 4:3', () => {
  const { editor, frame } = design(640, 640)
  const profile = () => safeZoneShape(editor, 'instagram.profile')
  expect(profile()).toMatchObject({ covered: [], circle: { x: 0, y: 0, width: 640, height: 640 } })
  editor.graph.updateNode(frame.id, { height: 480 })
  expect(safeZoneChoices(editor).some(choice => choice.circle)).toBe(false)
  expect(profile()).toBeNull()
  editor.graph.updateNode(frame.id, { width: 480 })
  expect(profile()?.circle?.width).toBe(480)
  editor.graph.updateNode(frame.id, { x: 20, y: 40, width: 488 })
  expect(profile()?.circle).toEqual({ x: 24, y: 40, width: 480, height: 480 })
})

test('sources give the host, date and provenance without changing the scene or history', () => {
  const { editor } = design(1080, 1080)
  const { sceneVersion } = editor.state
  const { canUndo } = editor.undo
  const choices = safeZoneChoices(editor)
  expect(choices.find(choice => choice.id === 'instagram.profile')?.source.official).toBe(false)
  expect(choices[0]?.source).toMatchObject({ host: 'help.instagram.com', official: true })
  for (const { id, source } of choices) {
    expect(source.host).toMatch(/^[a-z0-9.-]+\.[a-z]+$/)
    expect(source.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(safeZoneShape(editor, id)).not.toBeNull()
  }
  expect(editor.state.sceneVersion).toBe(sceneVersion)
  expect(editor.undo.canUndo).toBe(canUndo)
})
