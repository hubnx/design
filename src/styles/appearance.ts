const themes = { system: 'System', light: 'Light', dark: 'Dark' }
const uiSizes = { standard: 'Standard 100%', large: 'Large 115%', largest: 'Largest 130%' }

export type ThemeChoice = keyof typeof themes
export type UiSizeChoice = keyof typeof uiSizes
export type AppearancePrefs = { theme: ThemeChoice; contrast: 'system' | 'more'; uiSize: UiSizeChoice }

export const uiSizeChoices = Object.keys(uiSizes) as UiSizeChoice[]
export const appearanceGroups = [
  { name: 'theme', label: 'Theme', options: themes },
  { name: 'uiSize', label: 'Interface size', options: uiSizes },
] as const

const settings = {
  key: 'hubnx-design:appearance',
  themes: Object.keys(themes),
  sizes: uiSizeChoices,
}

// Keep readPrefs and applyAppearancePrefs self-contained so the head script runs the same code.
function readPrefs({ key, themes, sizes }: typeof settings, storage?: Pick<Storage, 'getItem'>): AppearancePrefs {
  try {
    const saved = JSON.parse((storage ?? localStorage).getItem(key) ?? 'null')
    if (saved && themes.includes(saved.theme) && sizes.includes(saved.uiSize)
        && (saved.contrast === 'system' || saved.contrast === 'more')) {
      return saved
    }
  } catch {
    console.warn('design.appearance.read_failed')
  }
  return { theme: 'system', contrast: 'system', uiSize: 'standard' }
}

export function loadAppearancePrefs(storage?: Pick<Storage, 'getItem'>) {
  return readPrefs(settings, storage)
}

// The head script already applied this tab's choices. Another tab may have changed storage since then.
export function appliedAppearancePrefs(): AppearancePrefs {
  const root = globalThis.document?.documentElement
  const uiSize = root?.getAttribute('data-ui-size')
  if (!uiSize) return loadAppearancePrefs()
  return {
    theme: root.getAttribute('data-theme') ?? 'system',
    contrast: root.getAttribute('data-contrast') ?? 'system',
    uiSize,
  } as AppearancePrefs
}

export async function saveAppearancePrefs(change: Partial<AppearancePrefs>, storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  // Tabs share one key. Read inside the lock so changes to different settings can't undo each other.
  // Reject on storage errors. A synchronous throw leaves a Web Lock held in Node 24.
  async function save() {
    const store = storage ?? localStorage
    const prefs = { ...loadAppearancePrefs(store), ...change }
    store.setItem(settings.key, JSON.stringify(prefs))
  }
  try {
    if (navigator.locks) await navigator.locks.request(settings.key, save)
    else await save()
    return true
  } catch {
    console.warn('design.appearance.write_failed')
  }
}

export function applyAppearancePrefs({ theme, contrast, uiSize }: AppearancePrefs, root = document.documentElement) {
  if (theme === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', theme)
  if (contrast === 'system') root.removeAttribute('data-contrast')
  else root.setAttribute('data-contrast', contrast)
  root.setAttribute('data-ui-size', uiSize)
}

export function appearanceInitScript() {
  return `(${applyAppearancePrefs})((${readPrefs})(${JSON.stringify(settings)}))`
}
