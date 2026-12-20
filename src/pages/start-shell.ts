import { JOBS, type Job } from '../jobs.ts'
import { isPixelSize } from '../size.ts'
import './shell.css'

declare const __JOB_ICONS__: Record<Job['slug'], string>

const jobIcons = __JOB_ICONS__
const jobs = document.querySelector('main.start nav[aria-label="Design jobs"]')!
for (const job of JOBS) {
  const link = document.createElement('a')
  link.href = job.path
  link.className = 'design-card'
  link.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24">${jobIcons[job.slug]}</svg>`
  const name = document.createElement('span')
  name.textContent = job.title
  const size = document.createElement('small')
  size.textContent = `${job.defaultWidth} × ${job.defaultHeight} px`
  link.append(name, size)
  jobs.append(link)
}

function validate(input: HTMLInputElement) {
  const value = input.valueAsNumber
  const valid = isPixelSize(value)
  input.ariaInvalid = String(!valid)
  const error = document.getElementById(input.getAttribute('aria-describedby')!)!
  if (valid) {
    error.innerHTML = ''
    return true
  }
  const message = value > Number.MAX_SAFE_INTEGER
    ? `Enter a whole number up to ${Number.MAX_SAFE_INTEGER} px.`
    : 'Enter a whole number of at least 1 px.'
  if (error.textContent?.trim() === message) return false
  error.innerHTML = `
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01" stroke-linecap="round"/>
    </svg>${message}`
  return false
}

const form = document.querySelector<HTMLFormElement>('main.start form')!
const fields = [...form.querySelectorAll('input')]
for (const field of fields) {
  field.addEventListener('input', () => {
    if (field.ariaInvalid === 'true') validate(field)
  })
}
form.addEventListener('submit', (event) => {
  const invalid = fields.filter((field) => !validate(field))
  if (invalid.length) {
    event.preventDefault()
    invalid[0].focus()
  }
})
