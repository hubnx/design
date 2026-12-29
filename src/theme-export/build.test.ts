import { expect, test } from 'vitest'
import { buildSlideTheme } from './build.ts'
import { slideLooks } from './slide-looks.ts'

const evergreen = slideLooks.find(look => look.slug === 'evergreen')!
const plum = slideLooks.find(look => look.slug === 'plum')!

test('Evergreen has the format 1 manifest, two unmodified notices and only the fonts missing', () => {
  const notices = { 'Playfair Display': '© Playfair\r\n', 'DM Sans': '  DM Sans\n' }
  const { folder, files, missingFiles } = buildSlideTheme(evergreen, notices)
  expect(folder).toBe('evergreen.hubnx-theme')
  const theme = JSON.parse(files['theme.json'])
  expect(theme).toEqual({
    format: 1, name: 'Evergreen', author: 'Hub Nexus', licence: 'CC0-1.0', aspect: '16:9',
    fonts: {
      heading: { family: 'Playfair Display', file: 'fonts/PlayfairDisplay.woff2', licence: 'OFL-1.1', weight: 600 },
      body: { family: 'DM Sans', file: 'fonts/DMSans.woff2', licence: 'OFL-1.1' },
      mono: { family: 'system' },
    },
    schemes: {
      light: {
        background: '#102f2b', surface: '#102f2b', text: '#fffae8',
        muted: '#ebd597', accent: '#ebd597', 'on-accent': '#102f2b',
      },
    },
    sizes: { title: 64, heading: 44, body: 28, small: 20 },
    spacing: { margin: 72, gap: 24 },
    layouts: {
      title: { align: 'center' }, section: { align: 'left', background: 'accent' },
      content: { align: 'left' }, picture: { fit: 'contain' }, quote: { align: 'center' },
    },
  })
  expect(files).toEqual({
    'theme.json': JSON.stringify(theme, null, 2) + '\n',
    'fonts/PlayfairDisplay-OFL.txt': notices['Playfair Display'],
    'fonts/DMSans-OFL.txt': notices['DM Sans'],
  })
  expect(missingFiles).toEqual(['fonts/PlayfairDisplay.woff2', 'fonts/DMSans.woff2'])
})

test('Plum shares one notice and one missing font across both roles', () => {
  const { files, missingFiles } = buildSlideTheme(plum, { Lora: 'Lora notice' })
  expect(files).toEqual({ 'theme.json': expect.any(String), 'fonts/Lora-OFL.txt': 'Lora notice' })
  expect(missingFiles).toEqual(['fonts/Lora.woff2'])
})

test('a missing notice names the family', () => {
  expect(() => buildSlideTheme(plum, {})).toThrow('design.theme.notice_missing: Lora')
})
