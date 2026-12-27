import { expect, test } from 'vitest'
import { getJob } from '../jobs.ts'
import { parseEditorLaunch } from './route.ts'

test('editor launches with a known job, template, import, blank size or document', () => {
  expect(parseEditorLaunch('?job=flyer')).toEqual({ kind: 'job', job: getJob('flyer') })
  expect(parseEditorLaunch('?template=flyer/bake-sale')).toEqual({ kind: 'template', template: 'flyer/bake-sale' })
  expect(parseEditorLaunch('?import=key-123')).toEqual({ kind: 'import', key: 'key-123' })
  expect(parseEditorLaunch('?w=1200&h=630')).toEqual({ kind: 'blank', size: { width: 1200, height: 630 } })
  expect(parseEditorLaunch('?doc=abc')).toEqual({ kind: 'document', id: 'abc' })
})

test.each(['flyer/', 'unknown/test', 'flyer/missing'])('passes %s to the catalogue for an inline error', (template) => {
  expect(parseEditorLaunch('?template=' + template)).toEqual({ kind: 'template', template })
})

test('document, template, import and job take precedence over blank dimensions, in that order', () => {
  const job = '?job=poster&w=1&h=2'
  const imported = job + '&import=pending-1'
  const template = imported + '&template=flyer/bake-sale'
  expect(parseEditorLaunch(template + '&doc=abc')).toEqual({ kind: 'document', id: 'abc' })
  expect(parseEditorLaunch(template)).toEqual({ kind: 'template', template: 'flyer/bake-sale' })
  expect(parseEditorLaunch(imported)).toEqual({ kind: 'import', key: 'pending-1' })
  expect(parseEditorLaunch(job)).toEqual({ kind: 'job', job: getJob('poster') })
})

test('a page as large as a download can hold opens, however narrow', () => {
  const width = 8192 * 8192
  expect(parseEditorLaunch(`?w=${width}&h=1`)).toEqual({ kind: 'blank', size: { width, height: 1 } })
})

test.each([
  '', '?job=unknown', '?doc=', '?template=', '?import=', '?import=%20%20',
  '?w=1200', '?w=0&h=1', '?w=2&h=-1', '?w=1.5&h=2', '?w=1&h=10px', '?w=Infinity&h=2',
  '?h=1', '?w=1&h=0.5', '?w=9007199254740992&h=1', '?w=1&h=9007199254740992', '?w=200000&h=200000', '?w=8193&h=8192',
])('invalid or missing launch parameters fall back to blank (%s)', (search) => {
  expect(parseEditorLaunch(search)).toEqual({ kind: 'blank' })
})
