// Gate 0, typing on a phone's keyboard: double-tap the flyer's headline until it is being edited (the engine goes one
// level deeper per double-tap, as Figma does, so a nested text takes several), then type the way a phone's on-screen
// keyboard does, as text inserted into the focused field with no key presses (Page.keyboard.insertText). Shared by
// the Chromium and the Safari-engine checks; both tap with touch events, as a finger does.
//
// Trap: the engine counts touch presses less than 500 ms apart as one run, and from the third press on a run only
// selects. Double-taps sent closer together than that never start editing, so the check pauses as a person would.
import type { Page } from 'playwright-core'
import { changeTimeout, reportTimeout, waitForTap } from './waits.ts'

export async function headlineOnScreen(page: Page) {
  return page.evaluate(() => {
    const editor = (window as any).gate0.editor
    const headline = [...editor.graph.nodes.values()].find((node: any) => node.type === 'TEXT' && node.name === 'Headline')
    const { x, y } = editor.graph.getAbsolutePosition(headline.id)
    const { zoom, panX, panY } = editor.state
    return { id: headline.id as string, text: headline.text as string, x: Math.round((x + headline.width / 2) * zoom + panX), y: Math.round((y + headline.height / 2) * zoom + panY) }
  })
}

export async function typeLikeAPhone(page: Page, doubleTap: (x: number, y: number) => Promise<void>) {
  const headline = await headlineOnScreen(page)
  const selectedAfterEach: string[] = []
  let editing = { editingId: null as string | null, focusedField: false }
  for (let attempt = 1; attempt <= 4 && editing.editingId !== headline.id; attempt++) {
    const selected = await page.evaluate(() => [...(window as any).gate0.editor.state.selectedIds])
    await doubleTap(headline.x, headline.y)
    const nextTapAt = await page.evaluate(() => performance.now() + 500)
    await waitForTap(page, selected, { id: headline.id, nextTapAt })
    editing = await page.evaluate(() => ({
      editingId: (window as any).gate0.editor.state.editingTextId as string | null,
      focusedField: document.activeElement?.hasAttribute('data-canvas-text-input') ?? false,
    }))
    selectedAfterEach.push(await page.evaluate(() => { const editor = (window as any).gate0.editor; return [...editor.state.selectedIds].map((id: string) => editor.graph.getNode(id)?.name).join(', ') }))
  }
  await page.keyboard.insertText('Pie day')
  await page.waitForFunction(({ id, text }) => (window as any).gate0.editor.graph.getNode(id).text !== text, headline, changeTimeout).catch(reportTimeout)
  const textAfter = await page.evaluate((id: string) => (window as any).gate0.editor.graph.getNode(id).text as string, headline.id)
  return {
    textBefore: headline.text, textAfter, ...editing, selectedAfterEach,
    doubleTapsToEdit: editing.editingId === headline.id ? selectedAfterEach.length : null,
    keyboardWouldShow: editing.focusedField,
    typingChangesText: textAfter !== headline.text && textAfter.includes('Pie day'),
  }
}
