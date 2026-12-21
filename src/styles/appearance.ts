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
  } catch (error) {
    console.warn('design.appearance.read_failed', error)
  }
  return { theme: 'system', contrast: 'system', uiSize: 'standard' }
}

export function loadAppearancePrefs(storage?: Pick<Storage, 'getItem'>) {
  return readPrefs(settings, storage)
}

export function saveAppearancePrefs(prefs: AppearancePrefs, storage?: Pick<Storage, 'setItem'>) {
  try {
    (storage ?? localStorage).setItem(settings.key, JSON.stringify(prefs))
  } catch (error) {
    console.warn('design.appearance.write_failed', error)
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
  return `<script>(${applyAppearancePrefs})((${readPrefs})(${JSON.stringify(settings)}))</script>`
}
