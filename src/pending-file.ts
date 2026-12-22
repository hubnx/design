// Hands one file from the start page to the editor. They are separate pages, and the file stays on this device.
import { finish } from './storage/browser-store.ts'

const DAY_MS = 86_400_000
interface PendingFile { key: string; file: File; staged: number }
export interface PendingFileStore { put(key: string, file: File): Promise<void>; take(key: string): Promise<File | null> }

export function createPendingFileStore(idb: IDBFactory | undefined = globalThis.indexedDB): PendingFileStore {
  async function run<T>(task: (files: IDBObjectStore) => () => T): Promise<T> {
    if (!idb) throw new Error('Browser storage isn’t available.')
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const opening = idb.open('hubnx-design-pending', 1)
      opening.onupgradeneeded = () => { opening.result.createObjectStore('files', { keyPath: 'key' }) }
      opening.onsuccess = () => resolve(opening.result)
      opening.onerror = () => reject(opening.error ?? new Error('Couldn’t open browser storage.'))
    })
    try {
      const tx = db.transaction(['files'], 'readwrite')
      const files = tx.objectStore('files')
      const taskResult = task(files)
      // A file whose editor never loaded would stay for good.
      const all = files.getAll()
      all.onsuccess = () => {
        for (const old of all.result as PendingFile[]) if (Date.now() - old.staged > DAY_MS) files.delete(old.key)
      }
      return await finish(tx, taskResult)
    } finally { db.close() }
  }
  return {
    put: (key, file) => run(files => {
      files.put({ key, file, staged: Date.now() } satisfies PendingFile)
      return () => undefined
    }),
    take: key => run(files => {
      const found = files.get(key)
      files.delete(key)
      return () => (found.result as PendingFile | undefined)?.file ?? null
    }),
  }
}
