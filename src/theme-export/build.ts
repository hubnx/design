import { THEME_LICENCE, type SlideLook } from './slide-looks.ts'

// Write format 1's example gives sizes and spacing for a whole deck. Each Design
// template's measurements are specific to a single slide.
const sizes = { title: 64, heading: 44, body: 28, small: 20 }
const spacing = { margin: 72, gap: 24 }

function font(family: string) {
  return { family, file: `fonts/${family.replaceAll(' ', '')}.woff2`, licence: 'OFL-1.1' }
}

export function buildSlideTheme(look: SlideLook, notices: Record<string, string>) {
  const { heading, body } = look.fonts
  const theme = {
    format: 1,
    name: look.name,
    author: 'Hub Nexus',
    licence: THEME_LICENCE,
    aspect: '16:9',
    fonts: {
      heading: { ...font(heading.family), weight: heading.weight },
      body: font(body.family),
      mono: { family: 'system' },
    },
    schemes: { light: look.scheme },
    sizes,
    spacing,
    layouts: {
      title: { align: 'center' },
      section: { align: 'left', background: 'accent' },
      content: { align: 'left' },
      picture: { fit: 'contain' },
      quote: { align: 'center' },
    },
  }
  const files: Record<string, string> = { 'theme.json': JSON.stringify(theme, null, 2) + '\n' }
  const fontFiles = new Set<string>()
  for (const { family, file } of [theme.fonts.heading, theme.fonts.body]) {
    if (fontFiles.has(file)) continue
    fontFiles.add(file)
    const notice = notices[family]
    if (notice === undefined) throw new Error(`design.theme.notice_missing: ${family}`)
    files[file.replace('.woff2', '-OFL.txt')] = notice
  }
  const missingFiles = Array.from(fontFiles).filter(file => !Object.hasOwn(files, file))
  return { folder: look.slug + '.hubnx-theme', files, missingFiles }
}
