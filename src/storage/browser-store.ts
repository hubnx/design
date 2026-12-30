import type { Job } from '../jobs.ts'

export const DB_NAME = 'hubnx-design'
export const DB_VERSION = 2
export const RECENT_PAGE_SIZE = 12
export type RecentKey = [updatedAt: number, id: string]
export class UpgradeBlocked extends Error {
  constructor() { super('Close other Design tabs and try again.') }
}

export interface DesignMeta { id: string; name: string; job: Job['slug'] | null; updatedAt: number; revision: number }
export interface StoredDesign { meta: DesignMeta; bytes: Uint8Array }
export interface SaveInput {
  id: string; name: string; job: Job['slug'] | null; bytes: Uint8Array; expectedRevision: number; updatedAt?: number
}
export type SaveResult = { status: 'saved'; meta: DesignMeta } | { status: 'conflict'; currentRevision: number }
export interface BrowserStore {
  load(id: string): Promise<StoredDesign | null>
  save(input: SaveInput): Promise<SaveResult>
  list(page?: { query?: string; after?: RecentKey; signal?: AbortSignal }): Promise<DesignMeta[]>
  readPreview(id: string, revision: number, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer> | null>
  savePreview(id: string, revision: number, png: Uint8Array<ArrayBuffer>): Promise<void>
}

export const finish = <T>(tx: IDBTransaction, value: () => T) => new Promise<T>((resolve, reject) => {
  tx.oncomplete = () => resolve(value())
  tx.onerror = () => reject(tx.error ?? new Error('Browser storage request failed.'))
  tx.onabort = () => reject(tx.error ?? new Error('Browser storage request was aborted.'))
})

/** Fails once storage has taken 30 seconds, so that no page waits for good; by `late` its work knows that nobody does. */
export async function inTime<T>(work: (late: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
  const late = new AbortController()
  const stop = signal ? AbortSignal.any([signal, late.signal]) : late.signal
  stop.throwIfAborted()
  const timer = setTimeout(() => late.abort(new Error('Storage didn’t answer.')), 30_000)
  const limit = new Promise<never>((_, reject) => { stop.onabort = () => reject(stop.reason) })
  try { return await Promise.race([work(stop), limit]) } finally { clearTimeout(timer); stop.onabort = null }
}

export function createBrowserStore(idb: IDBFactory | undefined = globalThis.indexedDB): BrowserStore & {
  remove(id: string, revision: number): Promise<void>
} {
  let dbPromise: Promise<IDBDatabase> | null = null

  function openDb(): Promise<IDBDatabase> {
    if (!idb) return Promise.reject(new Error('Browser storage isn’t available.'))
    return (dbPromise ??= inTime(late => new Promise<IDBDatabase>((resolve, reject) => {
      let blocked = false
      const request = idb.open(DB_NAME, DB_VERSION)
      request.onblocked = () => { blocked = true; reject(new UpgradeBlocked()) }
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' })
        if (!db.objectStoreNames.contains('bytes')) db.createObjectStore('bytes')
        request.transaction!.objectStore('meta').createIndex('recent', ['updatedAt', 'id'])
        db.createObjectStore('previews')
      }
      request.onsuccess = () => {
        const db = request.result
        if (blocked || late.aborted) { db.close(); return }
        db.onclose = () => { dbPromise = null }
        db.onversionchange = () => { db.close(); dbPromise = null }
        resolve(db)
      }
      request.onerror = () => reject(request.error ?? new Error('Couldn’t open browser storage.'))
    })).catch(error => { dbPromise = null; throw error }))
  }

  function recentTransaction<T>(stores: string[], mode: IDBTransactionMode, signal: AbortSignal | undefined,
    run: (tx: IDBTransaction) => () => T) {
    return inTime(async stop => {
      const db = await openDb()
      stop.throwIfAborted()
      const tx = db.transaction(stores, mode)
      const abort = () => { try { tx.abort() } catch { /* already finished */ } }
      stop.addEventListener('abort', abort)
      try { return await finish(tx, run(tx)) }
      finally { stop.removeEventListener('abort', abort) }
    }, signal)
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
    list(page) {
      const query = page?.query?.trim().toLowerCase() ?? ''
      return recentTransaction(['meta'], 'readonly', page?.signal, tx => {
        const rows: DesignMeta[] = []
        const range = page?.after && IDBKeyRange.upperBound(page.after, true)
        const request = tx.objectStore('meta').index('recent').openCursor(range, 'prev')
        request.onsuccess = () => {
          const cursor = request.result
          if (!cursor) return
          const row: DesignMeta = cursor.value
          if (!query || row.name.toLowerCase().includes(query)) rows.push(row)
          if (!page || rows.length <= RECENT_PAGE_SIZE) cursor.continue()
        }
        return () => rows
      })
    },
    readPreview(id, revision, signal) {
      return recentTransaction(['meta', 'previews'], 'readonly', signal, tx => {
        // Another tab may have saved since this card was listed, before it scrolled into view.
        const meta = tx.objectStore('meta').get(id)
        const read = tx.objectStore('previews').get(id)
        return () => meta.result?.revision === revision && read.result?.revision === revision ? read.result.png : null
      })
    },
    savePreview(id, revision, png) {
      return recentTransaction(['meta', 'previews'], 'readwrite', undefined, tx => {
        const read = tx.objectStore('meta').get(id)
        read.onsuccess = () => {
          if (read.result?.revision === revision) tx.objectStore('previews').put({ revision, png }, id)
        }
        return () => undefined
      })
    },
    remove(id, revision) {
      return recentTransaction(['meta', 'bytes', 'previews'], 'readwrite', undefined, tx => {
        const read = tx.objectStore('meta').get(id)
        read.onsuccess = () => {
          if (read.result?.revision !== revision) return
          for (const store of ['meta', 'bytes', 'previews']) tx.objectStore(store).delete(id)
        }
        return () => undefined
      })
    },
  }
}
