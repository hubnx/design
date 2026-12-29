import { inThePlace } from './place.ts'

interface OpenFileFormat { readonly kind: 'fig' | 'svg' | 'raster'; readonly extensions: readonly string[]; readonly mime: string }

const OPEN_FILE_FORMATS: readonly OpenFileFormat[] = [
  { kind: 'fig', extensions: ['.fig'], mime: '' },
  { kind: 'svg', extensions: ['.svg'], mime: 'image/svg+xml' },
  { kind: 'raster', extensions: ['.png'], mime: 'image/png' },
  { kind: 'raster', extensions: ['.jpg', '.jpeg'], mime: 'image/jpeg' },
  { kind: 'raster', extensions: ['.webp'], mime: 'image/webp' },
]

export const OPEN_FILE_ACCEPT = OPEN_FILE_FORMATS
  .flatMap(({ extensions, mime }) => [...extensions, ...(mime ? [mime] : [])]).join(',')

export const CANNOT_OPEN_FILE = 'Design can’t open this file. Try a valid .fig, SVG, PNG, JPG or WebP file.'

const MB = 1024 * 1024
export const MAX_IMPORT_BYTES = 100 * MB

export class FigTooLargeError extends Error {
  name = 'FigTooLargeError'

  constructor() {
    const where = import.meta.env.PHONE ? 'on this device' : inThePlace
    super(`This file is too large to open ${where} (over ${MAX_IMPORT_BYTES / MB} MB). Split it into smaller files and try again.`)
  }
}

export function importSizeError(bytes: number) {
  return bytes > MAX_IMPORT_BYTES ? new FigTooLargeError() : null
}

const extensionOf = (name: string, { extensions }: OpenFileFormat) => extensions.find(ext => name.trim().toLowerCase().endsWith(ext))

/** By type, else by the name's ending: browsers have no type for .fig, and a system can give any file none or a wrong one. */
export function classifyOpenFile({ name, type = '' }: { name: string; type?: string }): OpenFileFormat | null {
  const mime = type.toLowerCase().split(';')[0]!.trim()
  return OPEN_FILE_FORMATS.find(format => format.mime && format.mime === mime)
    ?? OPEN_FILE_FORMATS.find(format => extensionOf(name, format)) ?? null
}

export function titleFromOpenFile(name: string): string {
  const ending = OPEN_FILE_FORMATS.map(format => extensionOf(name, format)).find(Boolean) ?? ''
  const trimmed = name.trim()
  return trimmed.slice(0, trimmed.length - ending.length).trim() || 'Untitled'
}
