// Hands one file from the start page to the editor. They are separate pages, and the file stays on this device.
import { finish } from './storage/browser-store.ts'

const DAY_MS = 86_400_000

/** Fails once storage has taken 30 seconds, so that “Opening…” can’t stay for good, on either page. */
async function inTime<T>(storage: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Storage didn’t answer.')), 30_000) })
  try { return await Promise.race([storage, late]) } finally { clearTimeout(timer) }
}

interface PendingFile { key: string; file: File; staged: number }
const expired = ({ staged }: PendingFile) => Date.now() - staged > DAY_MS
export interface PendingFileStore {
  put(key: string, file: File): Promise<void>
  take(key: string): Promise<File | null>
  /** Removes the files that are too old to open, as every put and take does. */
  clean(): Promise<void>
}

export function createPendingFileStore(idb: IDBFactory | undefined = globalThis.indexedDB): PendingFileStore {
  const run = <T>(task: (files: IDBObjectStore) => () => T) => inTime(perform(task))
  async function perform<T>(task: (files: IDBObjectStore) => () => T): Promise<T> {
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
        for (const file of all.result as PendingFile[]) if (expired(file)) files.delete(file.key)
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
      const found = files.get(key) as IDBRequest<PendingFile | undefined>
      files.delete(key)
      return () => found.result && !expired(found.result) ? found.result.file : null
    }),
    clean: () => run(() => () => undefined),
  }
}
