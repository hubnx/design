// Rule: design tokens in src/styles/tokens.css match docs/research/ui.md §2–§4, expose all nine shared/web-parts names
// in every theme, and meet every WCAG contrast ratio specified in ui.md §3.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

const css = readFileSync(fileURLToPath(new URL('./tokens.css', import.meta.url)), 'utf8')

function readVars(block: string): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const [, name, value] of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    vars[name!] = value!.trim()
  }
  return vars
}

function readBlock(pattern: RegExp): string {
  const match = css.match(pattern)
  expect(match, `missing CSS block matching ${pattern}`).not.toBeNull()
  return match![1]!
}

function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => {
    const channel = parseInt(hex.slice(index, index + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
}

function contrastRatio(foreground: string, background: string): number {
  const [lighter, darker] = [relativeLuminance(foreground), relativeLuminance(background)].sort((a, b) => b - a)
  return Math.round(((lighter! + 0.05) / (darker! + 0.05)) * 100) / 100
}

const rootBase = readVars(readBlock(/^:root\s*\{([^}]*)\}/m))
const lightColours = readVars(readBlock(/:root,\s*\[data-theme="light"\]\s*\{([^}]*)\}/))
const darkMediaColours = readVars(readBlock(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{([^}]*)\}/))
const darkAttrColours = readVars(readBlock(/^\[data-theme="dark"\]\s*\{([^}]*)\}/m))
const moreContrastLight = readVars(readBlock(/^\[data-contrast="more"\]\s*\{([^}]*)\}/m))
const moreContrastDark = readVars(readBlock(/\[data-contrast="more"\]\[data-theme="dark"\][^{]*\{([^}]*)\}/))

const light = { ...rootBase, ...lightColours }
const darkMedia = { ...rootBase, ...darkMediaColours }
const darkAttr = { ...rootBase, ...darkAttrColours }
const highContrastLight = { ...light, ...moreContrastLight }
const highContrastDark = { ...darkAttr, ...moreContrastDark }

const sharedNames = ['--accent', '--ink', '--muted', '--line', '--surface', '--surface-2', '--wrong', '--radius', '--shadow']
const sharedColourNames = ['--accent', '--ink', '--muted', '--line', '--surface', '--surface-2', '--wrong']

describe('shared/web-parts token names', () => {
  test.each([
    ['light', light],
    ['dark (media)', darkMedia],
    ['dark (attribute)', darkAttr],
    ['more contrast light', highContrastLight],
    ['more contrast dark', highContrastDark],
  ])('defines all nine shared names in %s', (_, theme) => {
    for (const name of sharedNames) expect(theme[name], name).toBeTruthy()
  })

  test('defines all seven shared colour tokens identically in both dark selectors', () => {
    for (const name of sharedColourNames) expect(darkMediaColours[name], name).toBeTruthy()
    expect(darkMediaColours).toEqual(darkAttrColours)
  })
})

describe('ui.md §3 colour values', () => {
  test('accent, text, muted and danger match ui.md §3 in light and dark', () => {
    expect(light['--accent']).toBe('#b4470a')
    expect(light['--ink']).toBe('#0a0a0a')
    expect(light['--muted']).toBe('#6c6c6c')
    expect(light['--wrong']).toBe('#b42318')
    expect(darkMedia['--accent']).toBe('#f7a35c')
    expect(darkMedia['--ink']).toBe('#fafafa')
    expect(darkMedia['--muted']).toBe('#a1a1a1')
    expect(darkMedia['--wrong']).toBe('#ff6467')
  })

  test('more contrast uses pure white/black grounds and inks while preserving accent and semantic tokens', () => {
    for (const ground of ['--page', '--surface', '--surface-2', '--selected']) {
      expect(highContrastLight[ground]).toBe('#ffffff')
      expect(highContrastDark[ground]).toBe('#000000')
    }
    for (const stroke of ['--ink', '--muted', '--edge', '--line']) {
      expect(highContrastLight[stroke]).toBe('#000000')
      expect(highContrastDark[stroke]).toBe('#ffffff')
    }
    expect(highContrastLight['--selected-outline-width']).toBe('2px')
    expect(highContrastDark['--selected-outline-width']).toBe('2px')
    expect(highContrastLight['--accent']).toBe('#b4470a')
    expect(highContrastDark['--accent']).toBe('#f7a35c')
  })
})

describe('ui.md §3 WCAG contrast ratios', () => {
  const pairs: Array<[string, Record<string, string>, string, string, number]> = [
    ['light text on page', light, '--ink', '--page', 19.8],
    ['light text on surface', light, '--ink', '--surface', 18.16],
    ['light text on surface-2', light, '--ink', '--surface-2', 17.06],
    ['dark text on page', darkMedia, '--ink', '--page', 18.97],
    ['dark text on surface', darkMedia, '--ink', '--surface', 17.18],
    ['dark text on surface-2', darkMedia, '--ink', '--surface-2', 14.5],
    ['light muted on page', light, '--muted', '--page', 5.25],
    ['light muted on surface', light, '--muted', '--surface', 4.82],
    ['light muted on surface-2', light, '--muted', '--surface-2', 4.53],
    ['dark muted on page', darkMedia, '--muted', '--page', 7.66],
    ['dark muted on surface', darkMedia, '--muted', '--surface', 6.94],
    ['dark muted on surface-2', darkMedia, '--muted', '--surface-2', 5.86],
    ['light edge on page', light, '--edge', '--page', 3.95],
    ['light edge on surface', light, '--edge', '--surface', 3.62],
    ['light edge on surface-2', light, '--edge', '--surface-2', 3.4],
    ['dark edge on page', darkMedia, '--edge', '--page', 4.18],
    ['dark edge on surface', darkMedia, '--edge', '--surface', 3.78],
    ['dark edge on surface-2', darkMedia, '--edge', '--surface-2', 3.19],
    ['light accent on page', light, '--accent', '--page', 5.46],
    ['light accent on surface', light, '--accent', '--surface', 5.01],
    ['light accent on surface-2', light, '--accent', '--surface-2', 4.71],
    ['dark accent on page', darkMedia, '--accent', '--page', 9.76],
    ['dark accent on surface', darkMedia, '--accent', '--surface', 8.83],
    ['dark accent on surface-2', darkMedia, '--accent', '--surface-2', 7.46],
    ['light main label on accent', light, '--on-accent', '--accent', 5.46],
    ['dark main label on accent', darkMedia, '--on-accent', '--accent', 9.76],
    ['light main label on hover', light, '--on-accent', '--accent-hover', 7.23],
    ['light main label on pressed', light, '--on-accent', '--accent-pressed', 9.32],
    ['dark main label on hover', darkMedia, '--on-accent', '--accent-hover', 11.6],
    ['dark main label on pressed', darkMedia, '--on-accent', '--accent-pressed', 7.72],
    ['light text on selected', light, '--ink', '--selected', 17.78],
    ['light muted on selected', light, '--muted', '--selected', 4.72],
    ['light accent on selected', light, '--accent', '--selected', 4.9],
    ['light edge on selected', light, '--edge', '--selected', 3.55],
    ['dark text on selected', darkMedia, '--ink', '--selected', 14.85],
    ['dark muted on selected', darkMedia, '--muted', '--selected', 6.0],
    ['dark accent on selected', darkMedia, '--accent', '--selected', 7.64],
    ['dark edge on selected', darkMedia, '--edge', '--selected', 3.27],
    ['light danger on page', light, '--wrong', '--page', 6.57],
    ['light danger on surface', light, '--wrong', '--surface', 6.03],
    ['light danger on surface-2', light, '--wrong', '--surface-2', 5.67],
    ['dark danger on page', darkMedia, '--wrong', '--page', 6.85],
    ['dark danger on surface', darkMedia, '--wrong', '--surface', 6.21],
    ['dark danger on surface-2', darkMedia, '--wrong', '--surface-2', 5.24],
    ['light success on page', light, '--ok', '--page', 7.13],
    ['light success on surface', light, '--ok', '--surface', 6.54],
    ['light success on surface-2', light, '--ok', '--surface-2', 6.15],
    ['dark success on page', darkMedia, '--ok', '--page', 8.55],
    ['dark success on surface', darkMedia, '--ok', '--surface', 7.74],
    ['dark success on surface-2', darkMedia, '--ok', '--surface-2', 6.53],
    ['light warning on warn-ground', light, '--warn', '--warn-ground', 8.56],
    ['dark warning on warn-ground', darkMedia, '--warn', '--warn-ground', 10.2],
  ]

  test.each(pairs)('%s reaches %s:1', (_, theme, fg, bg, expected) => {
    expect(contrastRatio(theme[fg]!, theme[bg]!)).toBeGreaterThanOrEqual(expected)
    expect(contrastRatio(theme[fg]!, theme[bg]!)).toBe(expected)
  })
})

describe('theme, contrast and interface size selectors', () => {
  test('switches interface sizes on root font-size per ui.md §2', () => {
    expect(css).toMatch(/\[data-ui-size="standard"\]\s*\{\s*font-size:\s*100%;\s*\}/)
    expect(css).toMatch(/\[data-ui-size="large"\]\s*\{\s*font-size:\s*115%;\s*\}/)
    expect(css).toMatch(/\[data-ui-size="largest"\]\s*\{\s*font-size:\s*130%;\s*\}/)
    expect(css).toMatch(/@media\s*\(min-width:\s*1280px\)\s*\{\s*:root\s*\{\s*--text-dense:\s*0\.8125rem;\s*\}\s*\}/)
  })

  test('matches OS prefers-contrast: more values to data-contrast="more" in light and dark', () => {
    const mediaMoreBlock = readBlock(/@media\s*\(prefers-contrast:\s*more\)\s*\{([\s\S]*?)\n\}/)
    const mediaMoreLight = readVars(mediaMoreBlock.match(/:root,\s*\[data-theme="light"\]\s*\{([^}]*)\}/)![1]!)
    const mediaMoreDarkAttr = readVars(mediaMoreBlock.match(/\[data-theme="dark"\]\s*\{([^}]*)\}/)![1]!)
    const mediaMoreDarkOS = readVars(readBlock(/@media\s*\(prefers-contrast:\s*more\)\s*and\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{([^}]*)\}/))
    expect(mediaMoreLight).toEqual(moreContrastLight)
    expect(mediaMoreDarkAttr).toEqual(moreContrastDark)
    expect(mediaMoreDarkOS).toEqual(moreContrastDark)
  })

  test('system dark applies more contrast on the root and its children, except inside forced light', () => {
    const systemDark = readBlock(/@media \(prefers-color-scheme: dark\)\s*\{\s*(:root\[data-contrast="more"\][^}]+)\}/)
    const [selectors, declarations] = systemDark.split('{')
    expect(selectors!.trim().split(/,\s*\n\s*/)).toEqual([
      ':root[data-contrast="more"]:not([data-theme="light"])',
      ':root [data-contrast="more"]:not([data-theme="light"], [data-theme="light"] *)',
    ])
    expect(readVars(declarations!)).toEqual(moreContrastDark)
    expect({ ...darkMedia, ...lightColours, ...moreContrastLight }).toEqual(highContrastLight)
  })

  test('encodes ui.md §2 and §4 dimensions in rem (px / 16) and exact overlay shadow', () => {
    expect(light['--font-ui']).toBe('system-ui, sans-serif')
    expect(light['--space-1']).toBe('0.25rem')
    expect(light['--space-4']).toBe('1rem')
    expect(light['--space-16']).toBe('4rem')
    expect(light['--radius']).toBe('0.375rem')
    expect(light['--radius-panel']).toBe('0.625rem')
    expect(light['--touch-min']).toBe('2.75rem')
    expect(light['--width-dock']).toBe('17.5rem')
    expect(light['--width-page-max']).toBe('70rem')
    expect(light['--width-card-min']).toBe('8rem')
    expect(light['--shadow']).toBe('0 4px 16px #00000029')
  })
})
