import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export function writeFileAtomically(target: string, data: Uint8Array | string) {
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target + '.tmp', data)
  renameSync(target + '.tmp', target)
}
