// Hands one file from the start page to the editor. They are separate pages, and the file stays on this device.
import { finish, inTime } from './storage/browser-store.ts'

const DAY_MS = 86_400_000

// Its bytes, not the File itself: Safari can't store one in a private window (webkit.org/b/268037), nor read it back on
// the next page in an ordinary one.
interface PendingFile { key: string; bytes: ArrayBuffer; name: string; type: string; staged: number }
const expired = ({ staged }: PendingFile) => Date.now() - staged > DAY_MS
/** The file itself couldn’t be read, so nothing is wrong with the browser’s storage. */
export class FileNotRead extends Error {}
export interface PendingFileStore {
  put(key: string, file: File): Promise<void>
  take(key: string): Promise<File | null>
  /** Removes the files that are too old to open, as every put and take does. */
  clean(): Promise<void>
}

export function createPendingFileStore(idb: IDBFactory | undefined = globalThis.indexedDB): PendingFileStore {
  const run = <T>(task: (files: IDBObjectStore) => () => T) => inTime(async late => {
    if (!idb) throw new Error('Browser storage isn’t available.')
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const opening = idb.open('hubnx-design-pending', 1)
      opening.onupgradeneeded = () => { opening.result.createObjectStore('files', { keyPath: 'key' }) }
      opening.onsuccess = () => resolve(opening.result)
      opening.onerror = () => reject(opening.error ?? new Error('Couldn’t open browser storage.'))
    })
    try {
      // What comes too late changes nothing: a file taken out then would reach nobody, and Retry would find it gone.
      late.throwIfAborted()
      const tx = db.transaction(['files'], 'readwrite')
      late.addEventListener('abort', () => { try { tx.abort() } catch { /* it has just finished */ } })
      const files = tx.objectStore('files')
      const taskResult = task(files)
      // A file whose editor never loaded would stay for good.
      const all = files.getAll()
      all.onsuccess = () => {
        for (const file of all.result as PendingFile[]) if (expired(file)) files.delete(file.key)
      }
      return await finish(tx, taskResult)
    } finally { db.close() }
  })
  return {
    async put(key, file) {
      // One still on its way from the cloud may never arrive.
      const bytes = await inTime(() => file.arrayBuffer()).catch((cause: unknown) => { throw new FileNotRead('Couldn’t read the file.', { cause }) })
      await run(files => {
        files.put({ key, bytes, name: file.name, type: file.type, staged: Date.now() } satisfies PendingFile)
        return () => undefined
      })
    },
    take: key => run(files => {
      const found = files.get(key) as IDBRequest<PendingFile | undefined>
      files.delete(key)
      return () => {
        const stored = found.result
        return stored && !expired(stored) ? new File([stored.bytes], stored.name, { type: stored.type }) : null
      }
    }),
    clean: () => run(() => () => undefined),
  }
}
