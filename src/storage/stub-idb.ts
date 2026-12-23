// Minimal in-memory IndexedDB stub for storage tests. Tracks opened stores so tests can verify
// list() never reads file bytes, and serializes transactions like a real IndexedDB engine.
export interface StubIdbControls {
  idb: IDBFactory
  transactions: Array<{ stores: string[]; mode: IDBTransactionMode }>
  failNextOpen?: Error
  failNextWrite?: Error
  failNextRead?: Error
  /** A store whose lists never come. */
  silentStore?: string
}

interface StoreRecord {
  keyPath?: string
  data: Map<IDBValidKey, unknown>
}

export function createStubIndexedDB(): StubIdbControls {
  const dbs = new Map<string, { version: number; stores: Map<string, StoreRecord> }>()
  const transactions: Array<{ stores: string[]; mode: IDBTransactionMode }> = []
  let txChain = Promise.resolve()

  const controls: StubIdbControls = {
    idb: null as unknown as IDBFactory,
    transactions,
  }

  function makeDb(entry: { version: number; stores: Map<string, StoreRecord> }) {
    const db = {
      get objectStoreNames() {
        const names = [...entry.stores.keys()]
        return {
          contains: (name: string) => entry.stores.has(name),
          length: names.length,
          item: (index: number) => names[index] ?? null,
          [Symbol.iterator]: () => names[Symbol.iterator](),
        }
      },
      createObjectStore(name: string, options?: IDBObjectStoreParameters) {
        const record: StoreRecord = { keyPath: typeof options?.keyPath === 'string' ? options.keyPath : undefined, data: new Map() }
        entry.stores.set(name, record)
        return {}
      },
      close() {},
      onclose: null as (() => void) | null,
      onversionchange: null as (() => void) | null,
      transaction(storeNames: string | string[], mode: IDBTransactionMode = 'readonly') {
        const names = Array.isArray(storeNames) ? [...storeNames] : [storeNames]
        transactions.push({ stores: names, mode })
        const tx = {
          oncomplete: null as (() => void) | null,
          onerror: null as (() => void) | null,
          onabort: null as (() => void) | null,
          error: null as DOMException | Error | null,
          objectStore(name: string) {
            if (!names.includes(name)) throw new Error(`Store ${name} not in transaction`)
            const store = entry.stores.get(name)
            if (!store) throw new Error(`Missing store ${name}`)
            return {
              get(key: IDBValidKey) {
                const req: { result: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
                  result: undefined, onsuccess: null, onerror: null,
                }
                pendingOps.push(() => {
                  const val = store.data.get(key)
                  req.result = val === undefined ? undefined : structuredClone(val)
                  req.onsuccess?.()
                })
                return req
              },
              put(value: unknown, key?: IDBValidKey) {
                if (mode !== 'readwrite') throw new Error('Readonly transaction')
                const req: { result: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
                  result: undefined, onsuccess: null, onerror: null,
                }
                pendingOps.push(() => {
                  if (controls.failNextWrite) {
                    const err = controls.failNextWrite
                    controls.failNextWrite = undefined
                    tx.error = err
                    tx.onerror?.()
                    return false
                  }
                  const resolvedKey = store.keyPath ? (value as Record<string, IDBValidKey>)[store.keyPath] : key!
                  store.data.set(resolvedKey, structuredClone(value))
                  req.result = resolvedKey
                  req.onsuccess?.()
                })
                return req
              },
              delete(key: IDBValidKey) {
                if (mode !== 'readwrite') throw new Error('Readonly transaction')
                const req: { result: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
                  result: undefined, onsuccess: null, onerror: null,
                }
                pendingOps.push(() => {
                  store.data.delete(key)
                  req.onsuccess?.()
                })
                return req
              },
              getAll() {
                const req: { result: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
                  result: undefined, onsuccess: null, onerror: null,
                }
                pendingOps.push(() => {
                  if (controls.silentStore === name) return false
                  if (controls.failNextRead) {
                    tx.error = controls.failNextRead
                    controls.failNextRead = undefined
                    tx.onerror?.()
                    return false
                  }
                  req.result = [...store.data.values()].map((val) => structuredClone(val))
                  req.onsuccess?.()
                })
                return req
              },
            }
          },
        }
        const pendingOps: Array<() => boolean | void> = []
        // Serialize transactions in order; drain operations queued inside onsuccess callbacks before completing.
        txChain = txChain.then(async () => {
          await Promise.resolve()
          while (pendingOps.length) {
            const op = pendingOps.shift()!
            if (op() === false) return
          }
          tx.oncomplete?.()
        })
        return tx
      },
    }
    return db as unknown as IDBDatabase
  }

  controls.idb = {
    open(name: string, version = 1) {
      const req: {
        result: IDBDatabase | undefined
        error: Error | null
        onupgradeneeded: (() => void) | null
        onsuccess: (() => void) | null
        onerror: (() => void) | null
      } = { result: undefined, error: null, onupgradeneeded: null, onsuccess: null, onerror: null }
      void Promise.resolve().then(() => {
        if (controls.failNextOpen) {
          req.error = controls.failNextOpen
          controls.failNextOpen = undefined
          req.onerror?.()
          return
        }
        let entry = dbs.get(name)
        const needsUpgrade = !entry || entry.version < version
        if (!entry) {
          entry = { version, stores: new Map() }
          dbs.set(name, entry)
        } else if (needsUpgrade) {
          entry.version = version
        }
        const db = makeDb(entry)
        req.result = db
        if (needsUpgrade) req.onupgradeneeded?.()
        req.onsuccess?.()
      })
      return req as unknown as IDBOpenDBRequest
    },
  } as IDBFactory

  return controls
}
