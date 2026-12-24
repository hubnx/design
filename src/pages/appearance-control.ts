import { canPopUp, createPopup, popupHead } from '@hubnx/web-parts/popup'
import { type AppearancePrefs, appearanceGroups, applyAppearancePrefs, loadAppearancePrefs, saveAppearancePrefs } from '../styles/appearance.ts'
import './appearance-control.css'

const trigger = document.querySelector<HTMLButtonElement>('[data-appearance-open]')!
if (canPopUp) {
  const prefs = loadAppearancePrefs()
  const titleId = 'appearance-title'
  const dialog = createPopup({ className: 'appearance-dialog', titleId })
  const groups = appearanceGroups.map(({ name, label, options }) => {
    const radios = Object.entries(options).map(([value, text]) =>
      `<label><input type="radio" name="${name}" value="${value}" ${prefs[name] === value ? 'checked' : ''}>${text}</label>`
    ).join('')
    return `<fieldset><legend>${label}</legend><div>${radios}</div></fieldset>`
  })
  dialog.innerHTML = `<div class="appearance-panel">
    ${popupHead(titleId, 'Appearance')}
    ${groups.join('')}
    <label><input type="checkbox" name="contrast" ${prefs.contrast === 'more' ? 'checked' : ''}>More contrast</label>
  </div>`

  dialog.addEventListener('change', event => {
    const input = event.target as HTMLInputElement
    const change: Partial<AppearancePrefs> = input.name === 'contrast'
      ? { contrast: input.checked ? 'more' : 'system' }
      : { [input.name]: input.value }
    applyAppearancePrefs(Object.assign(prefs, change))
    void saveAppearancePrefs(change)
  })
  dialog.addEventListener('close', () => trigger.focus())
  trigger.addEventListener('click', () => dialog.showModal())
} else {
  trigger.hidden = true
}
