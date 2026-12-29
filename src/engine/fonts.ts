// Fonts come from this device or our own site. OpenPencil asks outside font servers for a family it lacks (Google Fonts,
// Bunny, Fontsource, Fontshare); those calls are turned off, and our OFL families answer instead, offered to the
// engine's one font manager as a host's installed fonts are. That reaches every path that loads a font (the editor,
// the JSX renderer, the canvas), where the editor's own loadFont option reached only the editor (Gate 0, check 7).
// Anything else falls back to the engine's bundled fonts, and Inter stands in for what's left.
import { DEFAULT_FONT_FAMILY } from '@open-pencil/core/constants'
import { DEFAULT_WEB_FONT_PROVIDER_SETTINGS, fontManager, standardFace, type HostFontFamily, type HostFontLoader } from '@open-pencil/core/text'
import { catalogueFaces, fontCatalogue, type FontFace } from './font-catalogue.ts'

export const siteFonts = [DEFAULT_FONT_FAMILY, ...Object.keys(fontCatalogue).concat('Noto Naskh Arabic').sort()]

const styleWeights: ReadonlyArray<readonly [RegExp, number]> = [
  [/thin|hairline/i, 100], [/extra ?light|ultra ?light/i, 200], [/light/i, 300], [/medium/i, 500],
  [/semi ?bold|demi ?bold/i, 600], [/extra ?bold|ultra ?bold/i, 800], [/bold/i, 700], [/black|heavy/i, 900],
]

/** A Figma style name ("SemiBold Italic") as a weight and slant. */
export function readStyle(style: string): { weight: number; italic: boolean } {
  const weight = styleWeights.find(([pattern]) => pattern.test(style))?.[1] ?? 400
  return { weight, italic: /italic|oblique/i.test(style) }
}

/** The face that draws `style` best: same slant first, then a variable face, then the nearest weight. */
export function pickFace(faces: readonly FontFace[], style: string): FontFace | undefined {
  const wanted = readStyle(style)
  const sameSlant = faces.filter((face) => face.italic === wanted.italic)
  const pool = sameSlant.length > 0 ? sameSlant : faces
  const variable = pool.find((face) => typeof face.weight !== 'number')
  if (variable) return variable
  return [...pool].sort((a, b) => Math.abs((a.weight as number) - wanted.weight) - Math.abs((b.weight as number) - wanted.weight))[0]
}

const allWeights = [100, 200, 300, 400, 500, 600, 700, 800, 900]

/** The faces each of our families offers, as the engine's font menus and matching read them. */
export function familyFaces(faces: readonly Pick<FontFace, 'weight' | 'italic'>[]) {
  return faces.flatMap(({ weight, italic }) => (typeof weight === 'number' ? [weight] :
    allWeights.filter((each) => each >= weight[0] && each <= weight[1])).map((each) => standardFace(each, italic)))
}

// One download per file: a variable font answers every weight of its family.
const downloads = new Map<string, Promise<ArrayBuffer | null>>()

function download(file: string): Promise<ArrayBuffer | null> {
  let pending = downloads.get(file)
  if (!pending) {
    // The comma in DM Sans's file stays a comma: Vite's own server doesn't read one back from %2C.
    pending = fetch(encodeURI(`/fonts/${file}`)).then((response) => {
      if (response.ok) return response.arrayBuffer()
      console.error('design.font.load_failed', file, response.status)
      downloads.delete(file)
      return null
    }).catch((error: unknown) => {
      // Offline or a cut-off download: forget it, so Retry fetches again.
      downloads.delete(file)
      throw error
    })
    downloads.set(file, pending)
  }
  return pending
}

export async function loadOurFont(family: string, style: string, read = download): Promise<ArrayBuffer | null> {
  const face = pickFace(catalogueFaces(family), style)
  if (!face) return null
  // Each caller gets its own copy, since the engine may hand the buffer on and detach it.
  return (await read(face.file))?.slice(0) ?? null
}

export function setFontFamilies(device: HostFontFamily[]): void {
  const catalogue = new Map(Object.entries(fontCatalogue).map(([family, faces]) => [family, familyFaces(faces)]))
  for (const { family, faces } of device) {
    const other = (catalogue.get(family) ?? []).filter(face => !faces.some(item => item.style === face.style && item.italic === face.italic))
    catalogue.set(family, [...faces, ...other])
  }
  fontManager.setHostFontCatalog(Array.from(catalogue, ([family, faces]) => ({ family, faces })))
}

export function keepFontsOnOurSite(read = download, device?: HostFontLoader): void {
  fontManager.setOnlineFontProviders(Object.fromEntries(Object.keys(DEFAULT_WEB_FONT_PROVIDER_SETTINGS).map((id) => [id, false])))
  setFontFamilies([])
  fontManager.setHostFontLoader(async (family, style) => await device?.(family, style) ?? loadOurFont(family, style, read))
}
