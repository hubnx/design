/** Minimal DOM-like two-node target (stage parent -> canvas child) with real capture -> target -> bubble ordering. */
export function createStagePair(rect: { left: number; top: number; width: number; height: number }) {
  type Listener = { fn: EventListener; capture: boolean }
  const stageListeners = new Map<string, Listener[]>()
  const canvasListeners = new Map<string, Listener[]>()

  const add = (map: Map<string, Listener[]>) => (type: string, fn: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture)
    const list = map.get(type) ?? []
    list.push({ fn: typeof fn === 'function' ? fn : fn.handleEvent.bind(fn), capture })
    map.set(type, list)
  }
  const remove = (map: Map<string, Listener[]>) => (type: string, fn: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture)
    const targetFn = typeof fn === 'function' ? fn : fn.handleEvent.bind(fn)
    const list = map.get(type)
    if (!list) return
    const index = list.findIndex((entry) => entry.fn === targetFn && entry.capture === capture)
    if (index >= 0) list.splice(index, 1)
  }

  const canvas = {
    focus() {},
    getBoundingClientRect: () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON: () => rect }) as DOMRect,
    addEventListener: add(canvasListeners),
    removeEventListener: remove(canvasListeners),
    dispatchEvent: () => true,
  }
  const stage = {
    querySelector: (selector: string) => (selector === 'canvas' ? (canvas as unknown as Element) : null),
    addEventListener: add(stageListeners),
    removeEventListener: remove(stageListeners),
    dispatchEvent: () => true,
  }

  /** `onControl`: the event falls on a control that lies over the canvas. */
  function fire(type: string, init: Record<string, unknown> = {}, onControl = false) {
    const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), init)
    if (onControl) Object.defineProperty(event, 'target', { value: {} })
    for (const entry of [...(stageListeners.get(type) ?? [])]) if (entry.capture) entry.fn(event)
    if (event.cancelBubble) return event
    if (!onControl) for (const entry of [...(canvasListeners.get(type) ?? [])]) entry.fn(event)
    for (const entry of [...(stageListeners.get(type) ?? [])]) if (!entry.capture) entry.fn(event)
    return event
  }

  return { stage, canvas, fire }
}
