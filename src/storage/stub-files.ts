import type { Files } from './file-store.ts'

export interface MemoryFileEntry { bytes: Uint8Array; changed: number }

export interface MemoryFilesControls {
  files: Files
  entries: Map<string, MemoryFileEntry>
  reads: string[]
  writes: string[]
  removes: string[]
  calls: number
  stalled: number
  failNextWrite?: Error
  failNextRemove?: Error
  failNextRead?: Error
  failNextList?: Error
  stallNext?: 'list' | 'read' | 'write'
  corruptNextRead?: boolean
  breakAt?: { call: number; done: boolean; onBreak?: () => void }
}

export function createMemoryFiles(entries = new Map<string, MemoryFileEntry>()): MemoryFilesControls {
  const controls: MemoryFilesControls = {
    files: null as unknown as Files,
    entries,
    reads: [],
    writes: [],
    removes: [],
    calls: 0,
    stalled: 0,
  }

  async function call<T>(kind: 'list' | 'read' | 'write' | 'remove', run: () => Promise<T>): Promise<T> {
    const n = ++controls.calls
    const stop = controls.breakAt
    if (stop && stop.call === n) {
      if (stop.done) await run()
      stop.onBreak?.()
      return new Promise<T>(() => {})
    }
    if (controls.stallNext === kind) {
      controls.stallNext = undefined
      controls.stalled++
      return new Promise<T>(() => {})
    }
    return run()
  }

  controls.files = {
    list: () => call('list', async () => {
      if (controls.failNextList) { const err = controls.failNextList; controls.failNextList = undefined; throw err }
      return [...entries.entries()].map(([name, { bytes, changed }]) => ({ name, size: bytes.byteLength, changed }))
    }),
    read: name => call('read', async () => {
      controls.reads.push(name)
      if (controls.failNextRead) { const err = controls.failNextRead; controls.failNextRead = undefined; throw err }
      const found = entries.get(name)
      if (!found) return null
      const bytes = found.bytes.slice()
      if (controls.corruptNextRead) {
        controls.corruptNextRead = false
        bytes[0] = (bytes[0] ?? 0) ^ 0xff
      }
      return new Blob([bytes])
    }),
    write: (name, file) => call('write', async () => {
      controls.writes.push(name)
      if (controls.failNextWrite) { const err = controls.failNextWrite; controls.failNextWrite = undefined; throw err }
      const bytes = new Uint8Array(await file.arrayBuffer())
      entries.set(name, { bytes, changed: Date.now() })
    }),
    remove: name => call('remove', async () => {
      controls.removes.push(name)
      if (controls.failNextRemove) { const err = controls.failNextRemove; controls.failNextRemove = undefined; throw err }
      entries.delete(name)
    }),
  }

  return controls
}
