// A phone's browser lays its keyboard over the page and doesn't resize the page, in Safari and Chrome alike. It only says
// how much is still in sight, so while the keyboard is open the editor takes that part (easy.css).

// In px. Less than the first is a bar of the browser's own; with less than the second there is no room for the top bar.
const KEYBOARD_MIN = 120
const TIGHT = 240

/** Marks the page while a keyboard covers part of it, and tells of each change to what is left, of the page or of its canvas. */
export function followKeyboard(canvas: Element, changed: (open: boolean) => void): () => void {
  const seen = typeof window === 'undefined' ? null : window.visualViewport
  if (!seen) return () => {}
  const { dataset, style } = document.documentElement
  let left = 0
  const mark = (height: number) => {
    if (height) {
      dataset.keyboard = height < TIGHT ? 'tight' : 'open'
      style.setProperty('--visible-top', `${seen.pageTop}px`)
      style.setProperty('--visible-height', `${height}px`)
    } else if (left) {
      delete dataset.keyboard
      style.removeProperty('--visible-top')
      style.removeProperty('--visible-height')
    }
  }
  const read = () => {
    // A pinch makes the part in sight smaller too.
    const open = seen.scale < 1.05 && window.innerHeight - seen.height > KEYBOARD_MIN
    const height = open ? seen.height : 0
    mark(height)
    if (height === left) return
    left = height
    changed(open)
  }
  // An alert above the canvas takes some of its height too.
  const resized = new ResizeObserver(() => { if (left) changed(true) })
  resized.observe(canvas)
  seen.addEventListener('resize', read)
  seen.addEventListener('scroll', read)
  return () => {
    resized.disconnect()
    seen.removeEventListener('resize', read)
    seen.removeEventListener('scroll', read)
    mark(0)
  }
}
