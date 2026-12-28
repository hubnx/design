// Rule: browser-store persists meta and bytes in hubnx-design IndexedDB, lists without reading bytes,
// and refuses stale revisions in one atomic transaction instead of overwriting another tab's save.
import { expect, test, vi, onTestFinished } from 'vitest'
import { createBrowserStore, finish, DB_NAME } from './browser-store.ts'
import { createStubIndexedDB, stubKeyRange } from './stub-idb.ts'

test('save and load round-trip meta and bytes with incrementing revisions', async () => {
  const { idb } = createStubIndexedDB()
  const store = createBrowserStore(idb)

  const first = await store.save({
    id: 'doc-1', name: 'Summer Flyer', job: 'flyer', bytes: new Uint8Array([1, 2, 3]), expectedRevision: 0, updatedAt: 1000,
  })
  expect(first).toEqual({
    status: 'saved',
    meta: { id: 'doc-1', name: 'Summer Flyer', job: 'flyer', updatedAt: 1000, revision: 1 },
  })

  const loaded = await store.load('doc-1')
  expect(loaded?.meta).toEqual({ id: 'doc-1', name: 'Summer Flyer', job: 'flyer', updatedAt: 1000, revision: 1 })
  expect([...loaded!.bytes]).toEqual([1, 2, 3])
  expect(await store.load('missing')).toBeNull()
})

test('list returns designs newest first and opens only the meta store (never reads file bytes)', async () => {
  const stub = createStubIndexedDB()
  const store = createBrowserStore(stub.idb)

  await store.save({ id: 'older', name: 'Old', job: null, bytes: new Uint8Array([9]), expectedRevision: 0, updatedAt: 100 })
  await store.save({ id: 'newer', name: 'New', job: 'poster', bytes: new Uint8Array([8]), expectedRevision: 0, updatedAt: 500 })

  stub.transactions.length = 0
  const list = await store.list()

  expect(list.map((entry) => entry.id)).toEqual(['newer', 'older'])
  expect(stub.transactions).toEqual([{ stores: ['meta'], mode: 'readonly' }])
})

test('save refuses stale revisions in one transaction without overwriting meta or bytes', async () => {
  const stub = createStubIndexedDB()
  const store = createBrowserStore(stub.idb)

  await store.save({ id: 'doc-1', name: 'V1', job: 'flyer', bytes: new Uint8Array([1]), expectedRevision: 0, updatedAt: 10 })
  const tabA = await store.save({ id: 'doc-1', name: 'Tab A', job: 'flyer', bytes: new Uint8Array([2]), expectedRevision: 1, updatedAt: 20 })
  expect(tabA).toEqual({ status: 'saved', meta: { id: 'doc-1', name: 'Tab A', job: 'flyer', updatedAt: 20, revision: 2 } })

  // Tab B still thinks the document is at revision 1.
  stub.transactions.length = 0
  const tabB = await store.save({ id: 'doc-1', name: 'Tab B', job: 'flyer', bytes: new Uint8Array([3]), expectedRevision: 1, updatedAt: 30 })
  expect(tabB).toEqual({ status: 'conflict', currentRevision: 2 })
  expect(stub.transactions).toHaveLength(1)
  expect(stub.transactions[0]).toEqual({ stores: ['meta', 'bytes'], mode: 'readwrite' })

  const stored = await store.load('doc-1')
  expect(stored?.meta.name).toBe('Tab A')
  expect(stored?.meta.revision).toBe(2)
  expect([...stored!.bytes]).toEqual([2])
})

test('fails loudly when browser storage is unavailable and recovers after a transient open error', async () => {
  const unavailable = createBrowserStore(undefined)
  await expect(unavailable.list()).rejects.toThrow(/storage isn’t available/i)

  const stub = createStubIndexedDB()
  stub.failNextOpen = new Error('Quota locked')
  const store = createBrowserStore(stub.idb)
  await expect(store.list()).rejects.toThrow('Quota locked')
  await expect(store.list()).resolves.toEqual([])
})

const draft = { id: 'draft', name: 'Draft', job: null, bytes: new Uint8Array([7]), expectedRevision: 0 }

test('v1 rows of both byte types still open, page and save after the upgrade', async () => {
  const { idb } = createStubIndexedDB()
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = idb.open(DB_NAME, 1)
    opening.onupgradeneeded = () => {
      opening.result.createObjectStore('meta', { keyPath: 'id' })
      opening.result.createObjectStore('bytes')
    }
    opening.onsuccess = () => resolve(opening.result)
    opening.onerror = reject
  })
  const tx = db.transaction(['meta', 'bytes'], 'readwrite')
  for (const id of ['a', 'b']) {
    tx.objectStore('meta').put({ id, name: id, job: null, revision: 3, updatedAt: 10 })
    tx.objectStore('bytes').put(id === 'a' ? new Uint8Array([1]).buffer : new Uint8Array([2]), id)
  }
  await finish(tx, () => db.close())
  const store = createBrowserStore(idb)
  expect((await store.load('a'))?.bytes).toEqual(new Uint8Array([1]))
  expect((await store.load('b'))?.bytes).toEqual(new Uint8Array([2]))
  expect((await store.list({})).map(row => row.id)).toEqual(['b', 'a'])
  expect(await store.readPreview('b', 3)).toBeNull()
  expect(await store.save({ ...draft, id: 'a', expectedRevision: 3 })).toMatchObject({ meta: { revision: 4 } })
  expect((await store.list()).map(row => row.id)).toEqual(['a', 'b'])
  expect((await store.load('a'))?.bytes).toEqual(draft.bytes)
  expect((await store.load('b'))?.bytes).toEqual(new Uint8Array([2]))
})

test('pages stop at the lookahead, resume exclusively through ties and find literal late matches with metadata alone', async () => {
  vi.stubGlobal('IDBKeyRange', stubKeyRange)
  onTestFinished(() => vi.unstubAllGlobals())
  const stub = createStubIndexedDB()
  const store = createBrowserStore(stub.idb)
  const ids = Array.from('abcdefghijklmnopqrst')
  for (const id of ids) await store.save({ ...draft, id, name: 'ac'.includes(id) ? 'Go.* Now' : 'Go123 Now', updatedAt: 10 })
  stub.transactions.length = 0
  const first = await store.list({})
  expect(first).toHaveLength(13)
  expect(stub.visited).toBe(13)
  const last = first[11]!
  const next = await store.list({ after: [last.updatedAt, last.id] })
  expect(next[0]).toEqual(first[12])
  expect(first.slice(0, 12).concat(next).map(row => row.id)).toEqual(ids.reverse())
  expect((await store.list({ query: '  GO.* ' })).map(row => row.id)).toEqual(['c', 'a'])
  expect(await store.list()).toHaveLength(20)
  expect(stub.transactions).toEqual(Array(4).fill({ stores: ['meta'], mode: 'readonly' }))
})

test('a superseded search and stalled preview transaction abort', async () => {
  const stub = createStubIndexedDB()
  const store = createBrowserStore(stub.idb)
  await store.save(draft)
  const controller = new AbortController()
  stub.silentStore = 'meta'
  const read = store.list({ signal: controller.signal })
  await vi.waitFor(() => expect(stub.transactions.at(-1)?.mode).toBe('readonly'), { timeout: 10_000 })
  controller.abort()
  expect(stub.aborted).toBe(1)
  await expect(read).rejects.toThrow()
  vi.useFakeTimers()
  onTestFinished(() => vi.useRealTimers())
  const write = expect(store.savePreview('draft', 1, draft.bytes)).rejects.toThrow('Storage didn’t answer.')
  await vi.advanceTimersByTimeAsync(30_000)
  await write
  expect(stub.aborted).toBe(2)
})

test('a blocked upgrade explains how to retry and closes the late connection', async () => {
  const stub = createStubIndexedDB()
  stub.blockNextOpen = true
  const store = createBrowserStore(stub.idb)
  await expect(store.list()).rejects.toThrow('Close other Design tabs and try again.')
  expect(stub.closed).toBe(1)
  await expect(store.list()).resolves.toEqual([])
})

test('only the current revision can write art, including across tabs and quota failures', async () => {
  const stub = createStubIndexedDB()
  const store = createBrowserStore(stub.idb)
  const other = createBrowserStore(stub.idb)
  await store.save(draft)
  await store.savePreview('draft', 1, draft.bytes)
  expect(await store.readPreview('draft', 1)).toEqual(draft.bytes)
  const bytes = new Uint8Array([2])
  await other.save({ ...draft, bytes, expectedRevision: 1 })
  // The card may have scrolled into view only after the other tab's save.
  expect(await store.readPreview('draft', 1)).toBeNull()
  expect(await store.readPreview('draft', 2)).toBeNull()
  stub.failNextWrite = new Error('Quota')
  await expect(other.savePreview('draft', 2, bytes)).rejects.toThrow('Quota')
  expect((await store.load('draft'))?.bytes).toEqual(bytes)
  await other.savePreview('draft', 2, bytes)
  stub.transactions.length = 0
  await store.savePreview('draft', 1, draft.bytes)
  expect(stub.transactions).toEqual([{ stores: ['meta', 'previews'], mode: 'readwrite' }])
  expect(await store.readPreview('draft', 2)).toEqual(bytes)
  expect(await store.readPreview('draft', 1)).toBeNull()
  expect(await store.save({ ...draft, expectedRevision: 1 })).toEqual({ status: 'conflict', currentRevision: 2 })
})

test('cancelling during open releases the search immediately and a late open starts no transaction', async () => {
  const stub = createStubIndexedDB()
  const store = createBrowserStore(stub.idb)
  await store.save(draft)
  expect(await store.list({})).toHaveLength(1)
  const open = stub.idb.open.bind(stub.idb)
  const pending = {} as IDBOpenDBRequest
  vi.spyOn(stub.idb, 'open').mockReturnValueOnce(pending)
  const controller = new AbortController()
  stub.transactions.length = 0
  const reason = new Error('Replaced')
  const answer = createBrowserStore(stub.idb).list({ signal: controller.signal }).catch(error => error)
  controller.abort(reason)
  const beforeOpen = await Promise.race([answer, new Promise(resolve => setImmediate(resolve))])
  const late = open(DB_NAME, 2)
  await new Promise<void>(resolve => {
    late.onsuccess = () => {
      Object.assign(pending, { result: late.result })
      pending.onsuccess!(new Event('success'))
      resolve()
    }
  })
  await answer
  expect(beforeOpen).toBe(reason)
  expect(stub.transactions).toEqual([])
})
