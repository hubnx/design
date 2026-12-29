import { computed, reactive, ref } from 'vue'
import { inField } from './focus.ts'
import { isPhoneViewport, keyboardTookHeight } from './viewport.ts'

export type EditorView = 'easy' | 'designer'
export type WidthBand = 'phone' | 'medium' | 'wide'
export type DockSide = 'left' | 'right'

export const WIDE_BREAKPOINT = 1280
export const VIEW_STORAGE_KEY = 'design.editor.view'
export const FOLDS_STORAGE_KEY = 'design.editor.folds'
export const PANEL_STORAGE_KEY = 'design.editor.panel'

type FoldKey = `${EditorView}:${WidthBand}:${DockSide}`
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export interface ViewControllerOptions {
  storage?: StorageLike | null
  width?: number
  height?: number
}

export function getWidthBand(width: number, height: number): WidthBand {
  return isPhoneViewport(width, height) ? 'phone' : width >= WIDE_BREAKPOINT ? 'wide' : 'medium'
}

const defaultFold = (view: EditorView, band: WidthBand, side: DockSide) =>
  side === 'right' ? view === 'easy' || band !== 'wide' : false

const windowSize = () => ({
  width: typeof window !== 'undefined' && typeof window.innerWidth === 'number' ? window.innerWidth : WIDE_BREAKPOINT,
  height: typeof window !== 'undefined' && typeof window.innerHeight === 'number' ? window.innerHeight : 900,
})

/** Owns the saved view choice, responsive effective view, per-view/band folds and temporary sheets. */
export function createViewController(options: ViewControllerOptions = {}) {
  let logged = false
  const logError = (error: unknown) => { if (!logged) { logged = true; console.error('design.view.storage_failed', error) } }
  function withStorage<T>(run: (store: StorageLike) => T, fallback: T): T {
    try {
      const store = options.storage !== undefined ? options.storage : typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null
      return store ? run(store) : fallback
    } catch (error) { logError(error); return fallback }
  }

  const preferred = ref<EditorView>(withStorage((s) => s.getItem(VIEW_STORAGE_KEY), null) === 'designer' ? 'designer' : 'easy')
  const folds = reactive<Partial<Record<FoldKey, boolean>>>({})
  const rawFolds = withStorage((s) => s.getItem(FOLDS_STORAGE_KEY), null)
  if (rawFolds) {
    try {
      for (const [k, v] of Object.entries(JSON.parse(rawFolds) as Record<string, unknown>)) if (typeof v === 'boolean') folds[k as FoldKey] = v
    } catch (error) { logError(error) }
  }

  const initial = windowSize()
  const width = ref(options.width ?? initial.width)
  const height = ref(options.height ?? initial.height)
  const band = computed<WidthBand>(() => getWidthBand(width.value, height.value))
  const canChoose = computed(() => band.value !== 'phone')
  const effective = computed<EditorView>(() => (canChoose.value ? preferred.value : 'easy'))

  const sheets = reactive<Partial<Record<DockSide, { key: FoldKey; hadSaved: boolean; prior: boolean }>>>({})
  const foldKey = (side: DockSide, v = effective.value, b = band.value): FoldKey => `${v}:${b}:${side}`

  function isFolded(side: DockSide, v = effective.value, b = band.value) {
    const key = foldKey(side, v, b)
    return sheets[side]?.key === key ? false : (folds[key] ?? defaultFold(v, b, side))
  }
  const showProperties = computed(() => effective.value === 'designer' && !isFolded('right'))
  function setFolded(side: DockSide, folded: boolean) {
    delete sheets[side]
    folds[foldKey(side)] = folded
    withStorage((s) => s.setItem(FOLDS_STORAGE_KEY, JSON.stringify(folds)), undefined)
  }
  const toggleFold = (side: DockSide) => setFolded(side, !isFolded(side))
  function openSheet(side: DockSide) {
    if (sheets[side]) return
    const key = foldKey(side)
    sheets[side] = { key, hadSaved: Object.hasOwn(folds, key), prior: folds[key] ?? defaultFold(effective.value, band.value, side) }
  }
  function closeSheet(side: DockSide) {
    const saved = sheets[side]
    if (!saved) return
    delete sheets[side]
    if (saved.hadSaved) folds[saved.key] = saved.prior
    else delete folds[saved.key]
  }
  // Easy's left slot holds one named panel; whether it shows is that slot's fold.
  const panel = ref(withStorage((s) => s.getItem(PANEL_STORAGE_KEY), null))
  function showPanel(name: string) {
    panel.value = name
    withStorage((s) => s.setItem(PANEL_STORAGE_KEY, name), undefined)
    setFolded('left', false)
  }
  function choose(next: EditorView) {
    if (!canChoose.value) return
    preferred.value = next
    withStorage((s) => s.setItem(VIEW_STORAGE_KEY, next), undefined)
  }
  function setViewport(nextWidth: number, nextHeight: number) { width.value = nextWidth; height.value = nextHeight }

  const onResize = () => {
    const next = windowSize()
    if (import.meta.env.PHONE) {
      const took = keyboardTookHeight({ width: width.value, height: height.value }, next, {
        touch: navigator.maxTouchPoints > 0, field: inField({ target: document.activeElement }),
      })
      document.documentElement.toggleAttribute('data-keyboard-took', took)
      if (took) return // Keep the original height through every frame of the keyboard animation.
    }
    setViewport(next.width, next.height)
  }
  const listen = options.width === undefined && options.height === undefined && typeof window !== 'undefined' && typeof window.addEventListener === 'function'
  if (listen) window.addEventListener('resize', onResize)
  const dispose = () => { if (listen) window.removeEventListener('resize', onResize) }

  return reactive({ preferred, effective, band, canChoose, width, height, choose, setViewport, isFolded, setFolded, toggleFold, openSheet, closeSheet, panel, showPanel, showProperties, dispose })
}

export type ViewController = ReturnType<typeof createViewController>
