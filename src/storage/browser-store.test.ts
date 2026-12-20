// Rule: browser-store persists meta and bytes in hubnx-design IndexedDB, lists without reading bytes,
// and refuses stale revisions in one atomic transaction instead of overwriting another tab's save.
import { expect, test } from 'vitest'
import { createBrowserStore } from './browser-store.ts'
import { createStubIndexedDB } from './stub-idb.ts'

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
