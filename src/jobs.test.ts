import { expect, test } from 'vitest'
import { JOBS, getJob } from './jobs.ts'

test('job slugs and folder paths follow release 1.8 in order', () => {
  const slugs = ['instagram-post', 'youtube-thumbnail', 'flyer', 'poster', 'banner', 'invitation', 'logo', 'slide']
  expect(JOBS.map((job) => job.slug)).toEqual(slugs)
  expect(JOBS.map((job) => job.path)).toEqual(slugs.map((slug) => `/${slug}/`))
  expect(new Set(JOBS.map((job) => job.slug)).size).toBe(JOBS.length)
})

test('each job has a unique lookup and unknown slugs have none', () => {
  for (const job of JOBS) expect(getJob(job.slug)).toBe(job)
  expect(getJob('unknown')).toBeUndefined()
})
