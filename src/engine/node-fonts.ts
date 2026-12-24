import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { keepFontsOnOurSite } from './fonts.ts'

export function useLocalFonts() {
  keepFontsOnOurSite(async (file) => {
    const bytes = await readFile(resolve(import.meta.dirname, '../../public/fonts', file))
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  })
}
