// Shared phone layout predicate (docs/research/ui.md §6), reused by Easy, Designer and phone layout.
export const PHONE_BREAKPOINT = 900
export const SIDEWAYS_PHONE_MAX_HEIGHT = 500

export function isPhoneViewport(width = window.innerWidth, height = window.innerHeight): boolean {
  return width < PHONE_BREAKPOINT || (height < SIDEWAYS_PHONE_MAX_HEIGHT && width > height)
}
