// Rule: browser-store and file-store persist meta, bytes and previews with identical caller-visible behavior,
// refusing stale revisions instead of overwriting another tab's save.
import { describe, expect, test, vi, onTestFinished } from 'vitest'
import { createBrowserStore, finish, DB_NAME } from './browser-store.ts'
import { createFileStore } from './file-store.ts'
import { createMemoryFiles } from './stub-files.ts'
import { createStubIndexedDB, stubKeyRange } from './stub-idb.ts'

const draft = { id: 'draft', name: 'Draft', job: null, bytes: new Uint8Array([7]), expectedRevision: 0 }

const stores = [
  ['browser-store', () => {
    const stub = createStubIndexedDB()
    return {
      store: createBrowserStore(stub.idb),
      other: () => createBrowserStore(stub.idb),
      failNextWrite: (error: Error) => { stub.failNextWrite = error },
      stallRead: () => { stub.silentStore = 'meta' },
      stallPreviewWrite: () => { stub.silentStore = 'meta' },
      waitForStall: () => vi.waitFor(() => expect(stub.transactions.at(-1)?.mode).toBe('readonly'), { timeout: 10_000 }),
    }
  }],
  ['file-store', () => {
    const stub = createStubIndexedDB()
    const mem = createMemoryFiles()
    const make = () => createFileStore(mem.files, createBrowserStore(stub.idb))
    return {
      store: make(),
      other: make,
      failNextWrite: (error: Error) => { mem.failNextWrite = error },
      stallRead: () => { mem.stallNext = 'list' },
      stallPreviewWrite: () => { mem.stallNext = 'write' },
      waitForStall: () => vi.waitFor(() => expect(mem.stalled).toBeGreaterThan(0), { timeout: 10_000 }),
    }
  }],
] as const

describe.each(stores)('%s', (_label, setup) => {
  test('save and load round-trip meta and bytes with incrementing revisions', async () => {
    const { store } = setup()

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

  test('list returns designs newest first', async () => {
    const { store } = setup()

    await store.save({ id: 'older', name: 'Old', job: null, bytes: new Uint8Array([9]), expectedRevision: 0, updatedAt: 100 })
    await store.save({ id: 'newer', name: 'New', job: 'poster', bytes: new Uint8Array([8]), expectedRevision: 0, updatedAt: 500 })

    const list = await store.list()
    expect(list.map((entry) => entry.id)).toEqual(['newer', 'older'])
  })

  test('save refuses stale revisions without overwriting meta or bytes', async () => {
    const { store } = setup()

    await store.save({ id: 'doc-1', name: 'V1', job: 'flyer', bytes: new Uint8Array([1]), expectedRevision: 0, updatedAt: 10 })
    const tabA = await store.save({ id: 'doc-1', name: 'Tab A', job: 'flyer', bytes: new Uint8Array([2]), expectedRevision: 1, updatedAt: 20 })
    expect(tabA).toEqual({ status: 'saved', meta: { id: 'doc-1', name: 'Tab A', job: 'flyer', updatedAt: 20, revision: 2 } })

    const tabB = await store.save({ id: 'doc-1', name: 'Tab B', job: 'flyer', bytes: new Uint8Array([3]), expectedRevision: 1, updatedAt: 30 })
    expect(tabB).toEqual({ status: 'conflict', currentRevision: 2 })

    const stored = await store.load('doc-1')
    expect(stored?.meta.name).toBe('Tab A')
    expect(stored?.meta.revision).toBe(2)
    expect([...stored!.bytes]).toEqual([2])
  })

  test('pages stop at the lookahead, resume exclusively through ties and find literal late matches', async () => {
    vi.stubGlobal('IDBKeyRange', stubKeyRange)
    onTestFinished(() => { vi.unstubAllGlobals() })
    const { store } = setup()
    const ids = Array.from('abcdefghijklmnopqrst')
    for (const id of ids) await store.save({ ...draft, id, name: 'ac'.includes(id) ? 'Go.* Now' : 'Go123 Now', updatedAt: 10 })
    const first = await store.list({})
    expect(first).toHaveLength(13)
    const last = first[11]!
    const next = await store.list({ after: [last.updatedAt, last.id] })
    expect(next[0]).toEqual(first[12])
    expect(first.slice(0, 12).concat(next).map(row => row.id)).toEqual(ids.reverse())
    expect((await store.list({ query: '  GO.* ' })).map(row => row.id)).toEqual(['c', 'a'])
    expect(await store.list()).toHaveLength(20)
  })

  test('a superseded search, cancelled preview read and stalled preview write abort', async () => {
    const env = setup()
    await env.store.save(draft)
    const controller = new AbortController()
    env.stallRead()
    const read = env.store.list({ signal: controller.signal })
    await env.waitForStall()
    controller.abort()
    await expect(read).rejects.toThrow()

    const previewCancel = new AbortController()
    env.stallRead()
    const preview = env.store.readPreview('draft', 1, previewCancel.signal)
    await env.waitForStall()
    previewCancel.abort()
    await expect(preview).rejects.toThrow()

    vi.useFakeTimers()
    onTestFinished(() => { vi.useRealTimers() })
    env.stallPreviewWrite()
    const write = expect(env.store.savePreview('draft', 1, draft.bytes)).rejects.toThrow('Storage didn’t answer.')
    await vi.advanceTimersByTimeAsync(30_000)
    await write
  })

  test('only the current revision can write art, including across instances and quota failures', async () => {
    const env = setup()
    const other = env.other()
    await env.store.save(draft)
    await env.store.savePreview('draft', 1, draft.bytes)
    expect(await env.store.readPreview('draft', 1)).toEqual(draft.bytes)
    const bytes = new Uint8Array([2])
    await other.save({ ...draft, bytes, expectedRevision: 1 })
    // The card may have scrolled into view only after the other tab's save.
    expect(await env.store.readPreview('draft', 1)).toBeNull()
    expect(await env.store.readPreview('draft', 2)).toBeNull()
    env.failNextWrite(new Error('Quota'))
    await expect(other.savePreview('draft', 2, bytes)).rejects.toThrow('Quota')
    expect((await env.store.load('draft'))?.bytes).toEqual(bytes)
    await other.savePreview('draft', 2, bytes)
    await env.store.savePreview('draft', 1, draft.bytes)
    expect(await env.store.readPreview('draft', 2)).toEqual(bytes)
    expect(await env.store.readPreview('draft', 1)).toBeNull()
    expect(await env.store.save({ ...draft, expectedRevision: 1 })).toEqual({ status: 'conflict', currentRevision: 2 })
  })
})

test('browser-store list opens only the meta store and conflict checks happen in one readwrite transaction', async () => {
  const stub = createStubIndexedDB()
  const store = createBrowserStore(stub.idb)
  await store.save({ id: 'older', name: 'Old', job: null, bytes: new Uint8Array([9]), expectedRevision: 0, updatedAt: 100 })
  await store.save({ id: 'newer', name: 'New', job: 'poster', bytes: new Uint8Array([8]), expectedRevision: 0, updatedAt: 500 })

  stub.transactions.length = 0
  expect((await store.list()).map(entry => entry.id)).toEqual(['newer', 'older'])
  expect(stub.transactions).toEqual([{ stores: ['meta'], mode: 'readonly' }])

  stub.transactions.length = 0
  expect(await store.save({ id: 'newer', name: 'Stale', job: 'poster', bytes: new Uint8Array([3]), expectedRevision: 0, updatedAt: 600 }))
    .toEqual({ status: 'conflict', currentRevision: 1 })
  expect(stub.transactions).toEqual([{ stores: ['meta', 'bytes'], mode: 'readwrite' }])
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

test('browser-store pages visit only 13 rows and abort stalled transactions in IndexedDB', async () => {
  vi.stubGlobal('IDBKeyRange', stubKeyRange)
  onTestFinished(() => { vi.unstubAllGlobals() })
  const stub = createStubIndexedDB()
  const store = createBrowserStore(stub.idb)
  for (const id of Array.from('abcdefghijklmnopqrst')) await store.save({ ...draft, id, name: 'Go', updatedAt: 10 })
  stub.transactions.length = 0
  expect(await store.list({})).toHaveLength(13)
  expect(stub.visited).toBe(13)
  expect(stub.transactions).toEqual([{ stores: ['meta'], mode: 'readonly' }])

  const controller = new AbortController()
  stub.silentStore = 'meta'
  const read = store.list({ signal: controller.signal })
  await vi.waitFor(() => expect(stub.transactions.at(-1)?.mode).toBe('readonly'), { timeout: 10_000 })
  controller.abort()
  expect(stub.aborted).toBe(1)
  await expect(read).rejects.toThrow()
})

test('a blocked upgrade explains how to retry and closes the late connection', async () => {
  const stub = createStubIndexedDB()
  stub.blockNextOpen = true
  const store = createBrowserStore(stub.idb)
  await expect(store.list()).rejects.toThrow('Close other Design tabs and try again.')
  expect(stub.closed).toBe(1)
  await expect(store.list()).resolves.toEqual([])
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

test('remove deletes meta, bytes and previews in one transaction only while revision matches', async () => {
  const stub = createStubIndexedDB()
  const store = createBrowserStore(stub.idb)
  await store.save({ ...draft, id: 'doc-1', bytes: new Uint8Array([1, 2]), updatedAt: 10 })
  await store.savePreview('doc-1', 1, new Uint8Array([9, 8]))
  await store.save({ ...draft, id: 'doc-1', bytes: new Uint8Array([3, 4]), expectedRevision: 1, updatedAt: 20 })
  await store.savePreview('doc-1', 2, new Uint8Array([7, 6]))

  async function readRaw(id: string) {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = stub.idb.open(DB_NAME, 2)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const tx = db.transaction(['meta', 'bytes', 'previews'], 'readonly')
    const meta = tx.objectStore('meta').get(id)
    const bytes = tx.objectStore('bytes').get(id)
    const preview = tx.objectStore('previews').get(id)
    return finish(tx, () => { db.close(); return { meta: meta.result, bytes: bytes.result, preview: preview.result } })
  }

  // Confirm all three rows exist before removal.
  expect(await readRaw('doc-1')).toEqual({
    meta: { id: 'doc-1', name: 'Draft', job: null, updatedAt: 20, revision: 2 },
    bytes: new Uint8Array([3, 4]),
    preview: { revision: 2, png: new Uint8Array([7, 6]) },
  })

  // Stale revision removes nothing.
  stub.transactions.length = 0
  await store.remove('doc-1', 1)
  expect(stub.transactions).toEqual([{ stores: ['meta', 'bytes', 'previews'], mode: 'readwrite' }])
  expect(await readRaw('doc-1')).toEqual({
    meta: { id: 'doc-1', name: 'Draft', job: null, updatedAt: 20, revision: 2 },
    bytes: new Uint8Array([3, 4]),
    preview: { revision: 2, png: new Uint8Array([7, 6]) },
  })

  // Matching revision removes all three stores in one transaction; inspect bytes and previews directly before any new write.
  stub.transactions.length = 0
  await store.remove('doc-1', 2)
  expect(stub.transactions).toEqual([{ stores: ['meta', 'bytes', 'previews'], mode: 'readwrite' }])
  expect(await readRaw('doc-1')).toEqual({ meta: undefined, bytes: undefined, preview: undefined })
  expect(await store.load('doc-1')).toBeNull()
  expect(await store.list()).toEqual([])
  expect(await store.readPreview('doc-1', 2)).toBeNull()
  // Removing a missing design is a harmless no-op.
  await expect(store.remove('missing', 1)).resolves.toBeUndefined()
})
