import { readFileSync } from 'node:fs'

// Give a real font names outside the catalogue without moving its tables.
export function fontFile(path: string, names: Record<string, string>) {
  const bytes = readFileSync(path)
  for (const [from, to] of Object.entries(names)) {
    const name = Buffer.from(from, 'utf16le').swap16()
    const replacement = Buffer.from(to.padEnd(from.length), 'utf16le').swap16()
    for (let at = bytes.indexOf(name); at >= 0; at = bytes.indexOf(name, at + name.length)) {
      replacement.copy(bytes, at)
    }
  }
  return new File([bytes], 'renamed.ttf')
}
