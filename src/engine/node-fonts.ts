import { readFile } from 'node:fs/promises'
import { keepFontsOnOurSite } from './fonts.ts'

export function useLocalFonts() {
  keepFontsOnOurSite(async (file) => {
    const bytes = await readFile(new URL(`../../public/fonts/${file}`, import.meta.url))
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  })
}
