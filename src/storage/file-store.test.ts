// Rule: file-store stores each design version atomically with .json written last, migrates IndexedDB
// designs safely with byte verification, never touches foreign files, and survives breaks at any call.
import { expect, test, vi, onTestFinished } from 'vitest'
import { createBrowserStore } from './browser-store.ts'
import { createFileStore } from './file-store.ts'
import { createMemoryFiles, type MemoryFileEntry } from './stub-files.ts'
import { createStubIndexedDB, stubKeyRange } from './stub-idb.ts'

const DAY_MS = 86_400_000

function defer() {
  let resolve!: () => void
  const promise = new Promise<void>(r => { resolve = r })
  return { promise, resolve }
}

function createLockManager() {
  const active = new Map<string, Promise<void>>()
  return {
    request<T>(name: string, work: () => Promise<T>): Promise<T> {
      const prev = active.get(name) ?? Promise.resolve()
      const run = prev.then(() => work(), () => work())
      const tail = run.then(() => undefined, () => undefined)
      active.set(name, tail)
      return run
    },
  }
}

function setProcessLocks(locks: ReturnType<typeof createLockManager> | undefined) {
  vi.stubGlobal('navigator', { ...globalThis.navigator, locks })
}

test('broken off anywhere during save leaves the design once and whole as old or new', async () => {
  onTestFinished(() => { vi.unstubAllGlobals() })
  async function setupFileDesign() {
    setProcessLocks(createLockManager())
    const entries = new Map<string, MemoryFileEntry>()
    const stub = createStubIndexedDB()
    const before = createBrowserStore(stub.idb)
    const initMem = createMemoryFiles(entries)
    const initStore = createFileStore(initMem.files, before)
    await initStore.save({ id: 'doc-1', name: 'Old', job: 'flyer', bytes: new Uint8Array([1, 2, 3]), expectedRevision: 0, updatedAt: 100 })
    await initStore.savePreview('doc-1', 1, new Uint8Array([9, 9]))
    return { entries, before }
  }

  // Count how many Files calls a save makes over an existing file version.
  const dry = await setupFileDesign()
  const dryMem = createMemoryFiles(dry.entries)
  await createFileStore(dryMem.files, dry.before).save({
    id: 'doc-1', name: 'New', job: 'poster', bytes: new Uint8Array([4, 5, 6, 7]), expectedRevision: 1, updatedAt: 200,
  })
  const totalCalls = dryMem.calls
  expect(totalCalls).toBeGreaterThanOrEqual(5)

  for (let call = 1; call <= totalCalls; call++) {
    for (const done of [false, true]) {
      const { entries, before } = await setupFileDesign()
      const broke = defer()
      const brokenMem = createMemoryFiles(entries)
      brokenMem.breakAt = { call, done, onBreak: broke.resolve }
      void createFileStore(brokenMem.files, before).save({
        id: 'doc-1', name: 'New', job: 'poster', bytes: new Uint8Array([4, 5, 6, 7]), expectedRevision: 1, updatedAt: 200,
      })
      await broke.promise

      // A new process after the crash starts with fresh Web Locks on the same files.
      setProcessLocks(createLockManager())
      const fresh = createFileStore(createMemoryFiles(entries).files, before)
      const list = await fresh.list()
      expect(list, `call=${call} done=${done}`).toHaveLength(1)
      const loaded = await fresh.load('doc-1')
      expect(loaded, `call=${call} done=${done}`).not.toBeNull()
      if (loaded!.meta.revision === 1) {
        expect(loaded!.meta).toEqual({ id: 'doc-1', name: 'Old', job: 'flyer', updatedAt: 100, revision: 1 })
        expect([...loaded!.bytes]).toEqual([1, 2, 3])
      } else {
        expect(loaded!.meta).toEqual({ id: 'doc-1', name: 'New', job: 'poster', updatedAt: 200, revision: 2 })
        expect([...loaded!.bytes]).toEqual([4, 5, 6, 7])
      }
      expect(list[0]).toEqual(loaded!.meta)
    }
  }

  // Also test breaking at every call when saving a new revision over a design still in before.
  async function setupLegacyDesign() {
    setProcessLocks(createLockManager())
    const entries = new Map<string, MemoryFileEntry>()
    const before = createBrowserStore(createStubIndexedDB().idb)
    await before.save({ id: 'doc-1', name: 'Old', job: 'flyer', bytes: new Uint8Array([1, 2, 3]), expectedRevision: 0, updatedAt: 100 })
    return { entries, before }
  }
  const dryLegacy = await setupLegacyDesign()
  const dryLegacyMem = createMemoryFiles(dryLegacy.entries)
  await createFileStore(dryLegacyMem.files, dryLegacy.before).save({
    id: 'doc-1', name: 'New', job: 'poster', bytes: new Uint8Array([4, 5, 6, 7]), expectedRevision: 1, updatedAt: 200,
  })
  expect(dryLegacyMem.calls).toBeGreaterThanOrEqual(3)
  for (let call = 1; call <= dryLegacyMem.calls; call++) {
    for (const done of [false, true]) {
      const { entries, before } = await setupLegacyDesign()
      const broke = defer()
      const brokenMem = createMemoryFiles(entries)
      brokenMem.breakAt = { call, done, onBreak: broke.resolve }
      void createFileStore(brokenMem.files, before).save({
        id: 'doc-1', name: 'New', job: 'poster', bytes: new Uint8Array([4, 5, 6, 7]), expectedRevision: 1, updatedAt: 200,
      })
      await broke.promise

      setProcessLocks(createLockManager())
      const fresh = createFileStore(createMemoryFiles(entries).files, before)
      const list = await fresh.list()
      expect(list, `legacy call=${call} done=${done}`).toHaveLength(1)
      const loaded = await fresh.load('doc-1')
      expect(loaded, `legacy call=${call} done=${done}`).not.toBeNull()
      expect(list[0]).toEqual(loaded!.meta)
      if (loaded!.meta.revision === 1) expect([...loaded!.bytes]).toEqual([1, 2, 3])
      else expect([...loaded!.bytes]).toEqual([4, 5, 6, 7])
    }
  }
})

test('broken off anywhere during move with three designs keeps each once and whole, and a second move empties before', async () => {
  onTestFinished(() => { vi.unstubAllGlobals() })
  const seed = [
    { id: 'old', name: 'Old', job: null, bytes: new Uint8Array([1, 1]), updatedAt: 100, preview: null },
    { id: 'mid', name: 'Mid', job: 'flyer' as const, bytes: new Uint8Array([2, 2, 2]), updatedAt: 200, preview: new Uint8Array([20, 21]) },
    { id: 'top', name: 'Top', job: 'poster' as const, bytes: new Uint8Array([3, 3, 3, 3]), updatedAt: 300, preview: new Uint8Array([30, 31, 32]) },
  ]

  async function setupBefore() {
    setProcessLocks(createLockManager())
    const entries = new Map<string, MemoryFileEntry>()
    const stub = createStubIndexedDB()
    const before = createBrowserStore(stub.idb)
    for (const item of seed) {
      await before.save({ id: item.id, name: item.name, job: item.job, bytes: item.bytes, expectedRevision: 0, updatedAt: item.updatedAt })
      if (item.preview) await before.savePreview(item.id, 1, item.preview)
    }
    return { entries, before }
  }

  const dry = await setupBefore()
  const dryMem = createMemoryFiles(dry.entries)
  await createFileStore(dryMem.files, dry.before).move()
  const totalCalls = dryMem.calls
  expect(totalCalls).toBeGreaterThanOrEqual(12)
  expect(await dry.before.list()).toEqual([])

  for (let call = 1; call <= totalCalls; call++) {
    for (const done of [false, true]) {
      const { entries, before } = await setupBefore()
      const broke = defer()
      const brokenMem = createMemoryFiles(entries)
      brokenMem.breakAt = { call, done, onBreak: broke.resolve }
      void createFileStore(brokenMem.files, before).move()
      await broke.promise

      // A new process after the crash starts with fresh Web Locks on the same files and IndexedDB.
      setProcessLocks(createLockManager())
      const fresh = createFileStore(createMemoryFiles(entries).files, before)
      const list = await fresh.list()
      expect(list.map(row => row.id), `call=${call} done=${done}`).toEqual(['top', 'mid', 'old'])
      for (const item of seed) {
        const loaded = await fresh.load(item.id)
        expect(loaded?.meta, `call=${call} done=${done}`).toEqual({
          id: item.id, name: item.name, job: item.job, updatedAt: item.updatedAt, revision: 1,
        })
        expect([...loaded!.bytes]).toEqual([...item.bytes])
        const preview = await fresh.readPreview(item.id, 1)
        expect(preview ? [...preview] : null).toEqual(item.preview ? [...item.preview] : null)
      }

      await fresh.move()
      expect(await before.list(), `after second move call=${call} done=${done}`).toEqual([])
      for (const item of seed) {
        expect([...(await fresh.load(item.id))!.bytes]).toEqual([...item.bytes])
        const preview = await fresh.readPreview(item.id, 1)
        expect(preview ? [...preview] : null).toEqual(item.preview ? [...item.preview] : null)
      }
    }
  }
})

test('two saves with the same expectedRevision at once produce one winner, one conflict and no leftover files after move a day later', async () => {
  vi.useFakeTimers()
  onTestFinished(() => { vi.useRealTimers() })
  vi.setSystemTime(10_000)

  const stub = createStubIndexedDB()
  const mem = createMemoryFiles()
  const store = createFileStore(mem.files, createBrowserStore(stub.idb))
  await store.save({ id: 'race', name: 'Start', job: null, bytes: new Uint8Array([0]), expectedRevision: 0, updatedAt: 10 })

  const [first, second] = await Promise.all([
    store.save({ id: 'race', name: 'First', job: 'flyer', bytes: new Uint8Array([1]), expectedRevision: 1, updatedAt: 20 }),
    store.save({ id: 'race', name: 'Second', job: 'poster', bytes: new Uint8Array([2]), expectedRevision: 1, updatedAt: 30 }),
  ])
  const results = [first, second]
  const winner = results.find(r => r.status === 'saved')
  const loser = results.find(r => r.status === 'conflict')
  expect(winner).toEqual({ status: 'saved', meta: { id: 'race', name: 'First', job: 'flyer', updatedAt: 20, revision: 2 } })
  expect(loser).toEqual({ status: 'conflict', currentRevision: 2 })

  // Even if a crashed writer had left an orphan file, move() removes it once it is over a day old.
  mem.entries.set('race.2.30.fig', { bytes: new Uint8Array([2]), changed: Date.now() })
  await store.move()
  expect(mem.entries.has('race.2.30.fig')).toBe(true)

  vi.advanceTimersByTime(DAY_MS + 1)
  await store.move()
  expect([...mem.entries.keys()].sort()).toEqual(['race.2.20.fig', 'race.2.20.json'])
  expect((await store.load('race'))?.meta.name).toBe('First')
})

test('uses navigator.locks per design across store instances and falls back to a promise chain without it', async () => {
  const stub = createStubIndexedDB()
  const mem = createMemoryFiles()
  const before = createBrowserStore(stub.idb)
  const storeA = createFileStore(mem.files, before)
  const storeB = createFileStore(mem.files, before)

  // Real navigator.locks in Node 24 serializes saves across two separate store instances.
  const key = 'hubnx-design:design:shared'
  let queued!: Promise<unknown>
  await navigator.locks.request(key, async () => {
    queued = storeB.save({ id: 'shared', name: 'B', job: null, bytes: new Uint8Array([2]), expectedRevision: 0, updatedAt: 20 })
    expect((await navigator.locks.query()).pending).toContainEqual(expect.objectContaining({ name: key }))
    expect(await mem.files.list()).toEqual([])
  })
  expect(await queued).toEqual({ status: 'saved', meta: { id: 'shared', name: 'B', job: null, updatedAt: 20, revision: 1 } })
  const [a, b] = await Promise.all([
    storeA.save({ id: 'shared', name: 'A', job: null, bytes: new Uint8Array([3]), expectedRevision: 1, updatedAt: 30 }),
    storeB.save({ id: 'shared', name: 'C', job: null, bytes: new Uint8Array([4]), expectedRevision: 1, updatedAt: 40 }),
  ])
  expect([a.status, b.status].sort()).toEqual(['conflict', 'saved'])

  // Without navigator.locks, the in-page promise chain serializes concurrent saves on the same design.
  setProcessLocks(undefined)
  onTestFinished(() => { vi.unstubAllGlobals() })
  const fallbackStore = createFileStore(createMemoryFiles().files, createBrowserStore(createStubIndexedDB().idb))
  const [f1, f2] = await Promise.all([
    fallbackStore.save({ id: 'solo', name: 'One', job: null, bytes: new Uint8Array([1]), expectedRevision: 0, updatedAt: 10 }),
    fallbackStore.save({ id: 'solo', name: 'Two', job: null, bytes: new Uint8Array([2]), expectedRevision: 0, updatedAt: 20 }),
  ])
  expect([f1.status, f2.status].sort()).toEqual(['conflict', 'saved'])
})

test('a full phone fails save on write error while keeping the former version loadable and listed, and removal errors still count as saved', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  onTestFinished(() => log.mockRestore())

  const stub = createStubIndexedDB()
  const mem = createMemoryFiles()
  const store = createFileStore(mem.files, createBrowserStore(stub.idb))
  await store.save({ id: 'doc-1', name: 'V1', job: 'flyer', bytes: new Uint8Array([1, 2]), expectedRevision: 0, updatedAt: 10 })

  // Failure writing .fig
  mem.failNextWrite = new Error('No space left')
  await expect(store.save({ id: 'doc-1', name: 'V2', job: 'flyer', bytes: new Uint8Array([3, 4]), expectedRevision: 1, updatedAt: 20 }))
    .rejects.toThrow('No space left')
  expect((await store.load('doc-1'))?.meta).toEqual({ id: 'doc-1', name: 'V1', job: 'flyer', updatedAt: 10, revision: 1 })
  expect([...(await store.load('doc-1'))!.bytes]).toEqual([1, 2])
  expect((await store.list()).map(r => r.name)).toEqual(['V1'])

  // Failure writing .json (after .fig succeeded)
  let writes = 0
  const baseWrite = mem.files.write
  mem.files.write = async (name, file) => {
    if (++writes === 2) throw new Error('Disk full on json')
    return baseWrite(name, file)
  }
  await expect(store.save({ id: 'doc-1', name: 'V2', job: 'flyer', bytes: new Uint8Array([3, 4]), expectedRevision: 1, updatedAt: 20 }))
    .rejects.toThrow('Disk full on json')
  mem.files.write = baseWrite
  expect((await store.load('doc-1'))?.meta.name).toBe('V1')
  expect((await store.list()).map(r => r.name)).toEqual(['V1'])

  // Failure removing older files still counts as saved
  mem.failNextRemove = new Error('Busy')
  const saved = await store.save({ id: 'doc-1', name: 'V2', job: 'flyer', bytes: new Uint8Array([5, 6]), expectedRevision: 1, updatedAt: 30 })
  expect(saved).toEqual({ status: 'saved', meta: { id: 'doc-1', name: 'V2', job: 'flyer', updatedAt: 30, revision: 2 } })
  expect((await store.load('doc-1'))?.meta.name).toBe('V2')
  expect([...(await store.load('doc-1'))!.bytes]).toEqual([5, 6])
})

test('editing a design still in before continues its revision, lists it once and removes its rows from before', async () => {
  const stub = createStubIndexedDB()
  const before = createBrowserStore(stub.idb)
  await before.save({ id: 'legacy', name: 'R1', job: 'slide', bytes: new Uint8Array([1]), expectedRevision: 0, updatedAt: 10 })
  await before.save({ id: 'legacy', name: 'R2', job: 'slide', bytes: new Uint8Array([2]), expectedRevision: 1, updatedAt: 20 })
  await before.savePreview('legacy', 2, new Uint8Array([8, 8]))

  const mem = createMemoryFiles()
  const store = createFileStore(mem.files, before)
  // Before editing, reads and previews come from before.
  expect((await store.load('legacy'))?.meta.revision).toBe(2)
  expect(await store.readPreview('legacy', 2)).toEqual(new Uint8Array([8, 8]))
  expect(await store.save({ id: 'legacy', name: 'Stale', job: 'slide', bytes: new Uint8Array([9]), expectedRevision: 1, updatedAt: 25 }))
    .toEqual({ status: 'conflict', currentRevision: 2 })

  // Editing continues at revision 3, lists once and clears before.
  const saved = await store.save({ id: 'legacy', name: 'R3', job: 'slide', bytes: new Uint8Array([3, 3]), expectedRevision: 2, updatedAt: 30 })
  expect(saved).toEqual({ status: 'saved', meta: { id: 'legacy', name: 'R3', job: 'slide', updatedAt: 30, revision: 3 } })
  expect((await store.list()).map(row => [row.id, row.revision])).toEqual([['legacy', 3]])
  expect(await before.load('legacy')).toBeNull()
  expect(await before.list()).toEqual([])
  expect(await before.readPreview('legacy', 2)).toBeNull()
})

test('300 designs: the first page reads only 13 .json files and zero .fig files', async () => {
  const stub = createStubIndexedDB()
  const mem = createMemoryFiles()
  const store = createFileStore(mem.files, createBrowserStore(stub.idb))
  const enc = new TextEncoder()
  for (let i = 0; i < 300; i++) {
    const id = `d-${String(i).padStart(3, '0')}`
    const stem = `${id}.1.${1000 + i}`
    mem.entries.set(`${stem}.fig`, { bytes: new Uint8Array([i & 255]), changed: 1000 + i })
    mem.entries.set(`${stem}.json`, { bytes: enc.encode(JSON.stringify({ name: `Design ${i}`, job: null })), changed: 1000 + i })
  }

  mem.reads.length = 0
  const page = await store.list({})
  expect(page).toHaveLength(13)
  expect(page[0]!.id).toBe('d-299')
  expect(page[12]!.id).toBe('d-287')
  expect(mem.reads).toHaveLength(13)
  expect(mem.reads.every(name => name.endsWith('.json'))).toBe(true)
})

test('strange ids return null without touching storage, and foreign files are never read, counted or removed', async () => {
  vi.useFakeTimers()
  onTestFinished(() => { vi.useRealTimers() })
  vi.setSystemTime(10 * DAY_MS)

  const stub = createStubIndexedDB()
  const before = createBrowserStore(stub.idb)
  const mem = createMemoryFiles()
  const foreignNames = ['notes.txt', 'plain.fig', '../x.1.100.json', `${'a'.repeat(65)}.1.100.json`, 'doc.0.100.json', 'doc.01.100.json', 'doc.1.100.tmp']
  for (const name of foreignNames) mem.entries.set(name, { bytes: new Uint8Array([1, 2, 3]), changed: 0 })

  const store = createFileStore(mem.files, before)
  for (const badId of ['../x', 'a'.repeat(65), '', 'bad/id', 'bad.id', 'has space']) {
    const beforeCalls = mem.calls
    const beforeTx = stub.transactions.length
    expect(await store.load(badId), badId).toBeNull()
    expect(await store.readPreview(badId, 1), badId).toBeNull()
    await expect(store.savePreview(badId, 1, new Uint8Array([1]))).resolves.toBeUndefined()
    await expect(store.save({ id: badId, name: 'X', job: null, bytes: new Uint8Array([1]), expectedRevision: 0 })).rejects.toThrow()
    expect(mem.calls, badId).toBe(beforeCalls)
    expect(stub.transactions.length, badId).toBe(beforeTx)
  }

  expect(await store.list()).toEqual([])
  await store.move()
  expect(mem.reads).toEqual([])
  expect(mem.removes).toEqual([])
  expect([...mem.entries.keys()].sort()).toEqual(foreignNames.sort())
})

test('load throws on missing .fig or unreadable .json, while list leaves out only the damaged row', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  onTestFinished(() => log.mockRestore())

  const stub = createStubIndexedDB()
  const mem = createMemoryFiles()
  const store = createFileStore(mem.files, createBrowserStore(stub.idb))
  await store.save({ id: 'good', name: 'Good', job: null, bytes: new Uint8Array([1]), expectedRevision: 0, updatedAt: 100 })
  await store.save({ id: 'no-fig', name: 'No Fig', job: null, bytes: new Uint8Array([2]), expectedRevision: 0, updatedAt: 200 })
  await store.save({ id: 'bad-json', name: 'Bad Json', job: null, bytes: new Uint8Array([3]), expectedRevision: 0, updatedAt: 300 })

  mem.entries.delete('no-fig.1.200.fig')
  mem.entries.set('bad-json.1.300.json', { bytes: new TextEncoder().encode('{broken'), changed: 300 })

  await expect(store.load('no-fig')).rejects.toThrow()
  await expect(store.load('bad-json')).rejects.toThrow()
  expect((await store.list()).map(row => row.id)).toEqual(['no-fig', 'good'])
})

test('move runs once when called twice at once, stops and logs on mismatch or write error, and continues on next call', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  onTestFinished(() => log.mockRestore())

  const stub = createStubIndexedDB()
  const before = createBrowserStore(stub.idb)
  await before.save({ id: 'a', name: 'A', job: null, bytes: new Uint8Array([1, 2]), expectedRevision: 0, updatedAt: 100 })
  await before.save({ id: 'b', name: 'B', job: null, bytes: new Uint8Array([3, 4]), expectedRevision: 0, updatedAt: 200 })

  const mem = createMemoryFiles()
  const store = createFileStore(mem.files, before)

  // Corrupt read-back on newest design ('b'): must not delete 'b' from before and must not move 'a' yet.
  mem.corruptNextRead = true
  await Promise.all([store.move(), store.move()])
  expect(log).toHaveBeenCalledWith('design.storage.move_failed', expect.any(Error))
  expect((await before.list()).map(r => r.id)).toEqual(['b', 'a'])
  expect([...(await store.load('b'))!.bytes]).toEqual([3, 4])

  // Next call moves both cleanly (newest first), and calling twice at once writes each file only once.
  mem.writes.length = 0
  await Promise.all([store.move(), store.move()])
  expect(await before.list()).toEqual([])
  expect(mem.writes).toEqual(['b.1.200.fig', 'b.1.200.json', 'a.1.100.fig', 'a.1.100.json'])
  expect([...(await store.load('a'))!.bytes]).toEqual([1, 2])
  expect([...(await store.load('b'))!.bytes]).toEqual([3, 4])
})

test('list merges and pages across files and before when before still holds duplicate rows', async () => {
  vi.stubGlobal('IDBKeyRange', stubKeyRange)
  onTestFinished(() => { vi.unstubAllGlobals() })

  const stub = createStubIndexedDB()
  const before = createBrowserStore(stub.idb)
  const mem = createMemoryFiles()
  const store = createFileStore(mem.files, before)

  // Seed 15 designs in before (updatedAt 1..15) and overwrite the newest 14 in files with newer timestamps,
  // simulating interrupted cleanup where old rows remain in before.
  for (let i = 1; i <= 15; i++) {
    const id = `d-${String(i).padStart(2, '0')}`
    await before.save({ id, name: `Before ${i}`, job: null, bytes: new Uint8Array([i]), expectedRevision: 0, updatedAt: i })
  }
  const enc = new TextEncoder()
  for (let i = 2; i <= 15; i++) {
    const id = `d-${String(i).padStart(2, '0')}`
    const stem = `${id}.2.${100 + i}`
    mem.entries.set(`${stem}.fig`, { bytes: new Uint8Array([100 + i]), changed: 100 + i })
    mem.entries.set(`${stem}.json`, { bytes: enc.encode(JSON.stringify({ name: `File ${i}`, job: null })), changed: 100 + i })
  }

  const page1 = await store.list({})
  expect(page1).toHaveLength(13)
  expect(page1[0]!.id).toBe('d-15')
  const last = page1[11]!
  const page2 = await store.list({ after: [last.updatedAt, last.id] })
  expect(page1.slice(0, 12).concat(page2).map(r => r.id)).toEqual(
    Array.from({ length: 15 }, (_, k) => `d-${String(15 - k).padStart(2, '0')}`),
  )
  // The oldest row (d-01) came from before and was not missed despite 14 duplicates ahead of it in before.
  expect(page2.at(-1)).toMatchObject({ id: 'd-01', name: 'Before 1', revision: 1 })
})
