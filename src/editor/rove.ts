import type { ObjectDirective } from 'vue'

// One Tab stop for a list or toolbar: arrows move inside it, Home and End jump to the ends.
const inside = (root: ParentNode, selector: string) => [...root.querySelectorAll<HTMLElement>(selector)]

function grid(root: HTMLElement) {
  const rows = inside(root, '[data-rove-row]')
  return (rows.length ? rows : [root]).map((row) => inside(row, '[data-rove]:not(:disabled)'))
}

function keepOneStop(root: HTMLElement, chosen?: EventTarget | null) {
  const items = grid(root).flat()
  const stop = items.find((item) => item === chosen)
    ?? items.find((item) => item.getAttribute('tabindex') === '0')
    ?? items.find((item) => item.getAttribute('aria-current') || item.getAttribute('aria-pressed') === 'true')
    ?? items[0]
  for (const item of items) item.setAttribute('tabindex', item === stop ? '0' : '-1')
}

function destination(rows: HTMLElement[][], target: EventTarget | null, key: string) {
  const r = rows.findIndex((row) => row.some((item) => item === target))
  const row = rows[r]
  if (!row) return
  const c = row.findIndex((item) => item === target)
  if (key === 'ArrowLeft') return row[c - 1]
  if (key === 'ArrowRight') return row[c + 1]
  if (rows.length === 1) return key === 'Home' ? row[0] : key === 'End' ? row.at(-1) : undefined
  const next = key === 'ArrowUp' ? rows[r - 1] : key === 'ArrowDown' ? rows[r + 1] : key === 'Home' ? rows[0] : key === 'End' ? rows.at(-1) : undefined
  const column = (name: string | null) => next?.find((item) => item.getAttribute('data-rove') === name)
  return column(row[c]!.getAttribute('data-rove')) ?? column('name') ?? next?.[0]
}

export const vRove: ObjectDirective<HTMLElement> = {
  mounted(root) {
    if (!root.querySelectorAll) return // a renderer without a DOM has nothing to move between
    root.addEventListener('focusin', (event) => keepOneStop(root, event.target))
    root.addEventListener('keydown', (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const next = destination(grid(root), event.target, event.key)
      if (!next) return
      event.preventDefault()
      keepOneStop(root, next)
      next.focus()
    })
    keepOneStop(root)
  },
  updated(root) { if (root.querySelectorAll) keepOneStop(root) },
}
