import { contrastRatio, pictureChecks, type PictureLuminance } from './contrast.ts'

export type ThemeFiles = Record<string, string | Uint8Array>
type Pictures = Record<string, PictureLuminance>
type Result = { ok: true } | { ok: false; errors: string[] }
type Fields = Record<string, unknown>

const schemes = ['light', 'dark']
const pairs = [
  ['text', 'background'], ['text', 'surface'],
  ['muted', 'background'], ['muted', 'surface'],
  ['on-accent', 'accent'], ['accent', 'background'],
] as const
const colours = new Set(pairs.flat())
const normalContrast = 4.5
// Include the small text used for picture captions and quote attributions.
const layoutSizes = new Map([
  ['title', 'title'], ['section', 'heading'], ['content', 'body'],
  ['picture', 'small'], ['quote', 'small'],
])
const fontPath = /^fonts\/[^/]+\.woff2$/i
const picturePath = /\.(png|jpe?g|webp|svg)$/i
const megabyte = 1_000_000
const encoder = new TextEncoder()
const woff2 = encoder.encode('wOF2')

function isLicence(value: unknown) {
  return typeof value === 'string' && /^[a-z0-9.+-]+$/i.test(value)
}

function isObject(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function localPath(path: string) {
  return path.length > 0 && !/^\/|\.\.|:|\/\/|\\|\bwww\./i.test(path)
}

function checkReference(label: string, path: unknown, files: ThemeFiles, errors: string[]): path is string {
  if (typeof path !== 'string' || !localPath(path)) {
    errors.push(`${label}: expected a path inside the theme folder, got ${path}`)
    return false
  }
  if (!Object.hasOwn(files, path)) {
    errors.push(`${label}: missing file ${path}`)
    return false
  }
  return true
}

// A namespace or an HTML parent can give elements inside the SVG HTML behaviour.
const activeElement = /<(?:[^<>\s/:]+:)?(?:script|style|foreignObject|animate\w*|set|discard|iframe|object|meta|img|embed|link|base|audio|video|source|track)\b/i
// Inline HTML can start the next attribute immediately after a closing quote.
const activeAttribute = /[\s/:'"](?:on[\w-]+|xml:base|style|srcdoc|data|http-equiv|srcset)\s*=/i
// Only ASCII whitespace can precede a local fragment. Keep quoted and unquoted
// values disjoint so a long run of spaces can only be consumed one way.
const externalReference = /(?:\b(?:href|src)\s*=|\burl\s*\()[ \t\r\n\f]*(?:["'][ \t\r\n\f]*[^# \t\r\n\f]|[^# \t\r\n\f"'])/i
// image-set accepts string URLs without url(). Reject indirect markup too.
const indirectContent = /<!DOCTYPE|<\?xml-stylesheet|@import|\bimage-set\s*\(|&(?:#|lt;|gt;)|\\|\0/i

function inertSvg(contents: string | Uint8Array) {
  let svg: string
  if (typeof contents === 'string') svg = contents
  else {
    let encoding = 'utf-8'
    if (contents[0] === 0xff && contents[1] === 0xfe) encoding = 'utf-16le'
    if (contents[0] === 0xfe && contents[1] === 0xff) encoding = 'utf-16be'
    try {
      svg = new TextDecoder(encoding, { fatal: true }).decode(contents)
    } catch {
      return false
    }
  }
  return !indirectContent.test(svg) && !activeElement.test(svg) &&
    !activeAttribute.test(svg) && !externalReference.test(svg)
}

function checkFiles(files: ThemeFiles, errors: string[]) {
  let total = 0
  const fonts: string[] = []
  for (const [path, contents] of Object.entries(files)) {
    const bytes = typeof contents === 'string' ? encoder.encode(contents) : contents
    total += bytes.byteLength
    if (!localPath(path)) errors.push(`${path}: path must stay inside the theme folder`)
    if (/(^|\/)preview\.png$|\.css$/i.test(path)) errors.push(`${path}: forbidden theme file`)
    if (/\.woff2$/i.test(path)) {
      fonts.push(path)
      if (!woff2.every((byte, index) => bytes[index] === byte)) errors.push(`${path}: must start with wOF2`)
    }
    if (/^images\//i.test(path) && !picturePath.test(path)) {
      errors.push(`${path}: picture must be PNG, JPEG, WebP or SVG`)
    }
    if (picturePath.test(path) && bytes.byteLength > 5 * megabyte) {
      errors.push(`${path}: picture exceeds 5 MB`)
    } else if (/\.svg$/i.test(path) && !inertSvg(contents)) {
      errors.push(`${path}: SVG must be inert`)
    }
  }
  if (fonts.length > 4) errors.push(`fonts: at most 4 woff2 files allowed, found ${fonts.join(', ')}`)
  if (total > 10 * megabyte) errors.push(`theme folder exceeds 10 MB (${total} bytes)`)
}

function checkFonts(fonts: Fields, files: ThemeFiles, errors: string[]) {
  for (const role of ['heading', 'body', 'mono']) {
    const font = fonts[role]
    if (font === undefined) continue
    const label = `fonts.${role}`
    const hasFields = isObject(font)
    const family = hasFields && typeof font.family === 'string' ? font.family.trim() : undefined
    if (!family) errors.push(`${label}: missing font family`)
    if (!hasFields) continue
    const { file, licence, lineHeight } = font
    if (family !== 'system' || file !== undefined) {
      if (checkReference(`${label}.file`, file, files, errors) && !fontPath.test(file)) {
        errors.push(`${label}.file: ${file} must be fonts/*.woff2`)
      }
    }
    if (family && typeof licence === 'string' && /^OFL-1\.1(?:-RFN|-no-RFN)?$/i.test(licence)) {
      checkReference(label, `fonts/${family}-OFL.txt`, files, errors)
    }
    const description = `${label}: ${family || 'font'}`
    if (family !== 'system' && !isLicence(licence)) errors.push(`${description} needs an SPDX licence identifier`)
    if (lineHeight !== undefined && (typeof lineHeight !== 'number' || lineHeight < 0.8 || lineHeight > 2)) {
      errors.push(`${description} lineHeight must be between 0.8 and 2.0`)
    }
  }
}

function checkRatio(pair: string, ratio: number, minimum: number, errors: string[], end = '') {
  if (ratio >= minimum) return
  // A near miss must not read as "4.50:1, needs 4.5:1".
  const rounded = ratio.toFixed(2)
  const value = Number(rounded) >= minimum ? ratio : rounded
  errors.push(`${pair} is ${value}:1${end}, needs ${minimum}:1`)
}

function checkSchemes(values: unknown = {}, errors: string[]) {
  const text: Record<string, string> = {}
  if (!isObject(values)) {
    errors.push('theme.json: schemes must be an object')
    return text
  }
  for (const name of schemes) {
    const scheme = values[name]
    if (name === 'dark' && scheme === undefined) continue
    if (!isObject(scheme)) {
      errors.push(`schemes.${name}: expected a colour scheme`)
      continue
    }
    const valid: Record<string, string> = {}
    for (const colour of colours) {
      const value = scheme[colour]
      if (typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)) valid[colour] = value
      else errors.push(`${name}: ${colour} must be #rrggbb`)
    }
    if (valid.text) text[name] = valid.text
    for (const [foreground, background] of pairs) {
      if (!valid[foreground] || !valid[background]) continue
      const ratio = contrastRatio(valid[foreground], valid[background])
      checkRatio(`${name}: ${foreground} on ${background}`, ratio, normalContrast, errors)
    }
  }
  return text
}

type Context = {
  files: ThemeFiles
  pictures: Pictures
  text: Record<string, string>
  required: number
  errors: string[]
}

function checkBackground(label: string, background: unknown, context: Context) {
  if (background === undefined || background === 'accent' || background === 'background') return
  const { files, text, errors } = context
  function checkPath(field: string, path: unknown): path is string {
    if (!checkReference(field, path, files, errors)) return false
    if (!picturePath.test(path)) {
      errors.push(`${field}: ${path} must be PNG, JPEG, WebP or SVG`)
      return false
    }
    return true
  }
  if (isObject(background)) {
    for (const name of schemes) {
      const path = background[name]
      if (checkPath(`${label}.background.${name}`, path) && text[name]) {
        checkPicture(label, name, path, context)
      }
    }
  } else if (checkPath(`${label}.background`, background)) {
    for (const name of Object.keys(text)) checkPicture(label, name, background, context)
  }
}

function checkPicture(label: string, name: string, path: string, context: Context) {
  const { pictures, text, required, errors } = context
  const pair = `${label}: ${name} text on ${path}`
  const picture = pictures[path]
  if (!picture || !(0 <= picture.p5 && picture.p5 <= picture.p95 && picture.p95 <= 1)) {
    errors.push(`${pair} needs picture luminance 0 ≤ p5 ≤ p95 ≤ 1`)
    return
  }
  for (const { end, contrast, minimum } of pictureChecks(text[name]!, picture, required)) {
    checkRatio(pair, contrast, minimum, errors, ` at its ${end}`)
  }
}

function checkLayouts(layouts: Fields, sizes: Fields, context: Omit<Context, 'required'>) {
  const { errors } = context
  for (const [name, layout] of Object.entries(layouts)) {
    const label = `layouts.${name}`
    const role = layoutSizes.get(name)
    if (!role) {
      errors.push(`${label}: unknown layout`)
      continue
    }
    if (!isObject(layout)) {
      errors.push(`${label}: expected a layout object`)
      continue
    }
    for (const key of Object.keys(layout)) {
      if (!['align', 'fit', 'background'].includes(key)) errors.push(`${label}.${key}: unknown layout property`)
    }
    if (layout.align !== undefined && layout.align !== 'left' && layout.align !== 'center' && layout.align !== 'right') {
      errors.push(`${label}.align: expected left, center or right`)
    }
    if (layout.fit !== undefined && layout.fit !== 'contain' && layout.fit !== 'cover') {
      errors.push(`${label}.fit: expected contain or cover`)
    }
    const points = sizes[role]
    const required = typeof points === 'number' && points >= 24 ? 3 : normalContrast
    checkBackground(label, layout.background, { ...context, required })
  }
}

export function validateTheme(files: ThemeFiles, pictures: Pictures = {}): Result {
  const json = files['theme.json']
  let theme: unknown
  if (typeof json !== 'string') return { ok: false, errors: ['theme.json: expected a JSON string'] }
  try {
    theme = JSON.parse(json)
  } catch {
    return { ok: false, errors: ['theme.json: unreadable JSON'] }
  }
  if (!isObject(theme)) return { ok: false, errors: ['theme.json: expected a theme object'] }

  const errors: string[] = []
  if (theme.format !== 1) errors.push('theme.json: format must be 1')
  if (!isLicence(theme.licence)) {
    errors.push('theme.json: licence must be a non-empty SPDX identifier')
  }
  checkFiles(files, errors)
  if (isObject(theme.fonts)) checkFonts(theme.fonts, files, errors)
  else if (theme.fonts !== undefined) errors.push('theme.json: fonts must be an object')
  const text = checkSchemes(theme.schemes, errors)
  let sizes: Fields = {}
  if (isObject(theme.sizes)) sizes = theme.sizes
  else if (theme.sizes !== undefined) errors.push('theme.json: sizes must be an object')
  if (isObject(theme.layouts)) checkLayouts(theme.layouts, sizes, { files, pictures, text, errors })
  else if (theme.layouts !== undefined) errors.push('theme.json: layouts must be an object')
  return errors.length ? { ok: false, errors } : { ok: true }
}
