import { afterEach, expect, test, vi } from 'vitest'
import { createBrowserStore } from './browser-store.ts'
import { createDesignStore } from './design-store.ts'
import type { Files } from './file-store.ts'
import { createMemoryFiles } from './stub-files.ts'
import { createStubIndexedDB, stubKeyRange } from './stub-idb.ts'

const app = vi.hoisted(() => ({ kept: null as Files | null }))
vi.mock('@hubnx/phone', () => ({ get kept() { return app.kept } }))

const design = { id: 'one', name: 'Fair', job: null, bytes: new Uint8Array([1, 2, 3]), expectedRevision: 0 }

afterEach(() => { app.kept = null; vi.unstubAllEnvs(); vi.unstubAllGlobals() })

test.each(['', 'true'])('in a browser designs stay in its storage, also those of the phone app’s own pages (PHONE=%j)', async PHONE => {
  vi.stubEnv('PHONE', PHONE)
  const { idb } = createStubIndexedDB()
  vi.stubGlobal('indexedDB', idb)
  const store = createDesignStore()
  expect(store).not.toHaveProperty('move')
  expect(store.lasting).toBeFalsy()
  await store.save(design)
  expect((await createBrowserStore(idb).list()).map(({ name }) => name)).toEqual(['Fair'])
})

test('the phone app keeps designs as files of its own, and brings over what its first version kept in the page', async () => {
  vi.stubEnv('PHONE', 'true')
  const { idb } = createStubIndexedDB(), { files, entries } = createMemoryFiles()
  app.kept = files
  vi.stubGlobal('indexedDB', idb)
  vi.stubGlobal('IDBKeyRange', stubKeyRange)
  const before = createBrowserStore(idb)
  await before.save({ ...design, id: 'first', name: 'From 1.0.0' })

  const store = createDesignStore()
  expect(store.lasting).toBe(true)
  await store.save(design)
  expect([...entries.keys()].map(name => name.replace(/\d{5,}/, 'time'))).toEqual(['one.1.time.fig', 'one.1.time.json'])
  expect((await store.list()).map(({ name }) => name).sort()).toEqual(['Fair', 'From 1.0.0'])
  await store.move!()
  expect(await before.list()).toEqual([])
  expect((await store.list()).map(({ name }) => name).sort()).toEqual(['Fair', 'From 1.0.0'])
  expect((await store.load('first'))?.bytes).toEqual(design.bytes)
})
