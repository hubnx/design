import { expect, test } from 'vitest'
import { getJob } from '../jobs.ts'
import { parseEditorLaunch } from './route.ts'

test('editor launches with a known job, template, blank size or document', () => {
  expect(parseEditorLaunch('?job=flyer')).toEqual({ kind: 'job', job: getJob('flyer') })
  expect(parseEditorLaunch('?template=flyer/bake-sale')).toEqual({ kind: 'template', template: 'flyer/bake-sale' })
  expect(parseEditorLaunch('?w=1200&h=630')).toEqual({ kind: 'blank', size: { width: 1200, height: 630 } })
  expect(parseEditorLaunch('?doc=abc')).toEqual({ kind: 'document', id: 'abc' })
})

test.each(['flyer/', 'unknown/test', 'flyer/missing'])('passes %s to the catalogue for an inline error', (template) => {
  expect(parseEditorLaunch('?template=' + template)).toEqual({ kind: 'template', template })
})

test.each([
  '', '?job=unknown', '?doc=', '?template=',
  '?w=1200', '?w=0&h=1', '?w=2&h=-1', '?w=1.5&h=2', '?w=1&h=10px', '?w=Infinity&h=2',
])('invalid or missing launch parameters fall back to blank (%s)', (search) => {
  expect(parseEditorLaunch(search)).toEqual({ kind: 'blank' })
})
