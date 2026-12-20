import { JOBS } from '../jobs.ts'
import './shell.css'

const jobs = document.querySelector('nav')!
for (const job of JOBS) {
  const link = document.createElement('a')
  link.href = job.path
  link.textContent = job.title
  jobs.append(link)
}
