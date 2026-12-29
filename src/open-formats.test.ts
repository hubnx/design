import { expect, test } from 'vitest'
import { classifyOpenFile, titleFromOpenFile } from './open-formats.ts'

test.each([
  ['Poster.fig', '', 'fig'],
  ['Poster.FIG', 'application/octet-stream', 'fig'],
  ['PHOTO.JPG', '', 'raster'],
  ['photo.jpeg', 'image/jpg', 'raster'],
  ['IMG_1234.HEIC', 'image/jpeg', 'raster'],
  ['image.jpg', 'image/jpeg', 'raster'],
  ['image.jpg', '', 'raster'],
  ['photo.webp', 'text/plain', 'raster'],
  ['', 'image/png', 'raster'],
  ['mark', 'image/svg+xml; charset=utf-8', 'svg'],
  ['notes.txt', 'text/plain', undefined],
  ['clip.gif', 'image/gif', undefined],
  ['fig', '', undefined],
])('“%s” of type “%s” opens as %s', (name, type, kind) => {
  expect(classifyOpenFile({ name, type })?.kind).toBe(kind)
})

test.each([
  ['Poster.FIG', 'Poster'], [' Summer sale .png', 'Summer sale'], ['v1.2.svg', 'v1.2'], ['Poster', 'Poster'], ['.fig', 'Untitled'], ['', 'Untitled'],
])('a design opened from “%s” is called “%s”', (name, title) => {
  expect(titleFromOpenFile(name)).toBe(title)
})
