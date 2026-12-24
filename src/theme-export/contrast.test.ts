import { expect, test } from 'vitest'
import { contrastOverPicture, contrastRatio, relativeLuminance } from './contrast.ts'

test('WCAG 2.2 linearises sRGB before weighting the channels', () => {
  expect(relativeLuminance('#000000')).toBe(0)
  expect(relativeLuminance('#FFFFFF')).toBe(1)
  expect(relativeLuminance('#ff0000')).toBe(0.2126)
  expect(relativeLuminance('#00ff00')).toBe(0.7152)
  expect(relativeLuminance('#0000ff')).toBe(0.0722)
  expect(relativeLuminance('#0a0a0a')).toBeCloseTo(0.00303527, 8)
  expect(relativeLuminance('#808080')).toBeCloseTo(0.2158605, 7)
})

test('contrast is symmetric and keeps the precision needed at 4.5:1', () => {
  expect(contrastRatio('#000000', '#ffffff')).toBe(21)
  expect(contrastRatio('#ffffff', '#000000')).toBe(21)
  expect(contrastRatio('#abcdef', '#abcdef')).toBe(1)
  expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48)
  expect(contrastRatio('#777777', '#ffffff')).toBeLessThan(4.5)
})

test('picture contrast uses linear percentiles and adds 0.2 to the required ratio', () => {
  const picture = { p5: 0.18, p95: 1 }
  const body = contrastOverPicture('#000000', picture, 4.5)
  expect(body.worst).toBeCloseTo(4.6)
  expect(body.ok).toBe(false)
  expect(contrastOverPicture('#000000', picture, 3).ok).toBe(true)
  const large = contrastOverPicture('#ffffff', { p5: 0, p95: 0.3 }, 3)
  expect(large.worst).toBeCloseTo(3)
  expect(large.ok).toBe(false)
})

test('large text can match a midtone even when both picture endpoints pass', () => {
  expect(contrastOverPicture('#767676', { p5: 0, p95: 1 }, 3)).toEqual({ ok: false, worst: 1 })
})

test.each([
  { required: 4.5, p5: 0.185, minimum: 4.7 },
  { required: 3, p5: 0.11, minimum: 3.2 },
])('picture contrast accepts exactly $minimum:1 and rejects a near miss', ({ required, p5, minimum }) => {
  expect(contrastOverPicture('#000000', { p5, p95: 1 }, required)).toEqual({ ok: true, worst: minimum })
  expect(contrastOverPicture('#000000', { p5: p5 - 1e-10, p95: 1 }, required).ok).toBe(false)
})
