import { canPopUp, createPopup, popupHead } from '@hubnx/web-parts/popup'
import { appearanceGroups, applyAppearancePrefs, loadAppearancePrefs, saveAppearancePrefs } from '../styles/appearance.ts'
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
    if (input.name === 'contrast') prefs.contrast = input.checked ? 'more' : 'system'
    else Object.assign(prefs, { [input.name]: input.value })
    applyAppearancePrefs(prefs)
    saveAppearancePrefs(prefs)
  })
  dialog.addEventListener('close', () => trigger.focus())
  trigger.addEventListener('click', () => dialog.showModal())
} else {
  trigger.hidden = true
}
