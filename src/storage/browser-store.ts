import type { Job } from '../jobs.ts'

export const DB_NAME = 'hubnx-design'
export const DB_VERSION = 1

export interface DesignMeta { id: string; name: string; job: Job['slug'] | null; updatedAt: number; revision: number }
export interface StoredDesign { meta: DesignMeta; bytes: Uint8Array }
export interface SaveInput {
  id: string; name: string; job: Job['slug'] | null; bytes: Uint8Array; expectedRevision: number; updatedAt?: number
}
export type SaveResult = { status: 'saved'; meta: DesignMeta } | { status: 'conflict'; currentRevision: number }
export interface BrowserStore {
  load(id: string): Promise<StoredDesign | null>
  save(input: SaveInput): Promise<SaveResult>
  list(): Promise<DesignMeta[]>
}

export const finish = <T>(tx: IDBTransaction, value: () => T) => new Promise<T>((resolve, reject) => {
  tx.oncomplete = () => resolve(value())
  tx.onerror = () => reject(tx.error ?? new Error('Browser storage request failed.'))
  tx.onabort = () => reject(tx.error ?? new Error('Browser storage request was aborted.'))
})

/** Fails once storage has taken 30 seconds, so that no page waits for good; by `late` its work knows that nobody does. */
export async function inTime<T>(work: (late: AbortSignal) => Promise<T>): Promise<T> {
  const late = new AbortController()
  const timer = setTimeout(() => late.abort(new Error('Storage didn’t answer.')), 30_000)
  const limit = new Promise<never>((_, reject) => { late.signal.onabort = () => reject(late.signal.reason) })
  try { return await Promise.race([work(late.signal), limit]) } finally { clearTimeout(timer) }
}

export function createBrowserStore(idb: IDBFactory | undefined = globalThis.indexedDB): BrowserStore {
  let dbPromise: Promise<IDBDatabase> | null = null

  function openDb(): Promise<IDBDatabase> {
    if (!idb) return Promise.reject(new Error('Browser storage isn’t available.'))
    return (dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = idb.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' })
        if (!db.objectStoreNames.contains('bytes')) db.createObjectStore('bytes')
      }
      request.onsuccess = () => {
        const db = request.result
        db.onclose = () => { dbPromise = null }
        db.onversionchange = () => { db.close(); dbPromise = null }
        resolve(db)
      }
      request.onerror = () => { dbPromise = null; reject(request.error ?? new Error('Couldn’t open browser storage.')) }
    }))
  }

  return {
    async load(id) {
      const tx = (await openDb()).transaction(['meta', 'bytes'], 'readonly')
      const metaReq = tx.objectStore('meta').get(id)
      const bytesReq = tx.objectStore('bytes').get(id)
      return finish(tx, () => {
        const meta = metaReq.result as DesignMeta | undefined
        const raw = bytesReq.result as Uint8Array | ArrayBuffer | undefined
        return meta && raw ? { meta, bytes: raw instanceof Uint8Array ? raw : new Uint8Array(raw) } : null
      })
    },
    async save(input) {
      // Check revision and write both stores in one readwrite transaction so two tabs never overwrite each other.
      const tx = (await openDb()).transaction(['meta', 'bytes'], 'readwrite')
      const metaStore = tx.objectStore('meta')
      const bytesStore = tx.objectStore('bytes')
      let result: SaveResult = { status: 'conflict', currentRevision: 0 }
      const readReq = metaStore.get(input.id)
      readReq.onsuccess = () => {
        const currentRevision = (readReq.result as DesignMeta | undefined)?.revision ?? 0
        if (currentRevision !== input.expectedRevision) { result = { status: 'conflict', currentRevision }; return }
        const meta: DesignMeta = {
          id: input.id, name: input.name, job: input.job, updatedAt: input.updatedAt ?? Date.now(), revision: currentRevision + 1,
        }
        metaStore.put(meta)
        bytesStore.put(input.bytes, input.id)
        result = { status: 'saved', meta }
      }
      return finish(tx, () => result)
    },
    async list() {
      const tx = (await openDb()).transaction(['meta'], 'readonly')
      const req = tx.objectStore('meta').getAll()
      return finish(tx, () => ((req.result as DesignMeta[] | undefined) ?? []).slice().sort((a, b) => b.updatedAt - a.updatedAt))
    },
  }
}
