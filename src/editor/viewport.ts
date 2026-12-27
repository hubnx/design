// Shared phone layout predicate (docs/research/ui.md §6), reused by Easy, Designer and phone layout.
export const PHONE_BREAKPOINT = 900
export const SIDEWAYS_PHONE_MAX_HEIGHT = 500

export function isPhoneViewport(width = window.innerWidth, height = window.innerHeight): boolean {
  if (import.meta.env.PHONE && document.documentElement.hasAttribute('data-keyboard-took')) return width < PHONE_BREAKPOINT
  return width < PHONE_BREAKPOINT || (height < SIDEWAYS_PHONE_MAX_HEIGHT && width > height)
}

type Size = { width: number; height: number }

/** Keep the pre-keyboard arrangement, including a tablet's docks. A real turn changes the width. */
export function keyboardTookHeight(before: Size, now: Size, { touch, field }: { touch: boolean; field: boolean }) {
  const sideways = before.height < SIDEWAYS_PHONE_MAX_HEIGHT && before.width > before.height
  return touch && field && !sideways && now.width === before.width && now.height < before.height
}
