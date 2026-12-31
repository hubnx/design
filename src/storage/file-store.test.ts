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
  expect([...mem.entries.keys()].sort()).toEqual(['moved', 'race.2.20.fig', 'race.2.20.json'])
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
  const secondSave = () => store.save({ id: 'doc-1', name: 'V2', job: 'flyer', bytes: new Uint8Array([3, 4]), expectedRevision: 1, updatedAt: 20 })
  await expect(secondSave()).rejects.toThrow('Disk full on json')
  // Nothing of it stays, since Retry needs that room.
  expect([...mem.entries.keys()].sort()).toEqual(['doc-1.1.10.fig', 'doc-1.1.10.json'])
  writes = 0
  mem.failNextRemove = new Error('Busy')
  await expect(secondSave()).rejects.toThrow('Disk full on json')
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
  expect([...mem.entries.keys()].sort()).toEqual([...foreignNames, 'moved'].sort())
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

test('move runs once when called twice at once, skips a design that fails to read, write or verify, and moves it on retry', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  onTestFinished(() => log.mockRestore())

  const seed = [
    { id: 'old', name: 'Old', job: null, bytes: new Uint8Array([1, 1]), updatedAt: 100, preview: new Uint8Array([10]) },
    { id: 'mid', name: 'Mid', job: 'flyer' as const, bytes: new Uint8Array([2, 2, 2]), updatedAt: 200, preview: new Uint8Array([20, 21]) },
    { id: 'top', name: 'Top', job: 'poster' as const, bytes: new Uint8Array([3, 3, 3, 3]), updatedAt: 300, preview: new Uint8Array([30, 31, 32]) },
  ]
  async function setupThree() {
    const stub = createStubIndexedDB()
    const before = createBrowserStore(stub.idb)
    for (const item of seed) {
      await before.save({ id: item.id, name: item.name, job: item.job, bytes: item.bytes, expectedRevision: 0, updatedAt: item.updatedAt })
      await before.savePreview(item.id, 1, item.preview)
    }
    const mem = createMemoryFiles()
    return { stub, before, mem, store: createFileStore(mem.files, before) }
  }

  // 1. Middle design cannot be read from before: top and old move to files, mid stays whole in before.
  {
    const { before, mem, store } = await setupThree()
    const baseLoad = before.load.bind(before)
    let failedOnce = false
    before.load = async id => {
      if (id === 'mid' && !failedOnce) { failedOnce = true; throw new Error('Corrupt IndexedDB row') }
      return baseLoad(id)
    }
    log.mockClear()
    await store.move()
    expect(log).toHaveBeenCalledWith('design.storage.move_failed', expect.any(Error))
    expect((await before.list()).map(r => r.id)).toEqual(['mid'])
    expect([...mem.entries.keys()].filter(k => k.endsWith('.json')).sort()).toEqual(['old.1.100.json', 'top.1.300.json'])
    expect([...(await before.load('mid'))!.bytes]).toEqual([2, 2, 2])
    expect(await before.readPreview('mid', 1)).toEqual(new Uint8Array([20, 21]))

    await store.move()
    expect(await before.list()).toEqual([])
    expect([...(await store.load('mid'))!.bytes]).toEqual([2, 2, 2])
    expect(await store.readPreview('mid', 1)).toEqual(new Uint8Array([20, 21]))
  }

  // 2. Middle design cannot be written to files: top and old move to files, mid stays whole in before without a committed .json.
  {
    const { before, mem, store } = await setupThree()
    const baseWrite = mem.files.write
    let failedOnce = false
    mem.files.write = async (name, file) => {
      if (name === 'mid.1.200.fig' && !failedOnce) { failedOnce = true; throw new Error('No space left') }
      return baseWrite(name, file)
    }
    log.mockClear()
    await store.move()
    expect(log).toHaveBeenCalledWith('design.storage.move_failed', expect.any(Error))
    expect((await before.list()).map(r => r.id)).toEqual(['mid'])
    expect([...mem.entries.keys()].filter(k => k.endsWith('.json')).sort()).toEqual(['old.1.100.json', 'top.1.300.json'])
    expect([...(await before.load('mid'))!.bytes]).toEqual([2, 2, 2])
    expect(await before.readPreview('mid', 1)).toEqual(new Uint8Array([20, 21]))

    await store.move()
    expect(await before.list()).toEqual([])
    expect([...(await store.load('mid'))!.bytes]).toEqual([2, 2, 2])
  }

  // 3. Rejected verification read leaves no .json committed, keeps the failed design in before, and still moves the rest.
  {
    const { before, mem, store } = await setupThree()
    const baseRead = mem.files.read
    let failedOnce = false
    mem.files.read = async name => {
      if (name === 'mid.1.200.fig' && !failedOnce) { failedOnce = true; throw new Error('Disk read error') }
      return baseRead(name)
    }
    log.mockClear()
    await store.move()
    expect(log).toHaveBeenCalledWith('design.storage.move_failed', expect.any(Error))
    expect(mem.entries.has('mid.1.200.json')).toBe(false)
    expect((await before.list()).map(r => r.id)).toEqual(['mid'])
    expect([...mem.entries.keys()].filter(k => k.endsWith('.json')).sort()).toEqual(['old.1.100.json', 'top.1.300.json'])
    expect([...(await store.load('mid'))!.bytes]).toEqual([2, 2, 2])
  }

  // 4. Corrupt read-back on mid keeps mid uncommitted in before, moves top and old, and concurrent move() writes once.
  {
    const { before, mem, store } = await setupThree()
    const baseRead = mem.files.read
    let corruptedOnce = false
    mem.files.read = async name => {
      if (name === 'mid.1.200.fig' && !corruptedOnce) { corruptedOnce = true; mem.corruptNextRead = true }
      return baseRead(name)
    }
    log.mockClear()
    await Promise.all([store.move(), store.move()])
    expect(log).toHaveBeenCalledWith('design.storage.move_failed', expect.any(Error))
    expect(mem.entries.has('mid.1.200.json')).toBe(false)
    expect((await before.list()).map(r => r.id)).toEqual(['mid'])
    expect([...mem.entries.keys()].filter(k => k.endsWith('.json')).sort()).toEqual(['old.1.100.json', 'top.1.300.json'])

    mem.writes.length = 0
    await Promise.all([store.move(), store.move()])
    expect(await before.list()).toEqual([])
    expect(mem.writes).toEqual(['mid.1.200.fig', 'mid.1.200.png', 'mid.1.200.json', 'moved'])
    expect([...(await store.load('mid'))!.bytes]).toEqual([2, 2, 2])
  }
})

test('list retries from the scan when autosave replaces a .json mid-read, and drops only a row still missing after 3 retries', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  onTestFinished(() => log.mockRestore())

  const stub = createStubIndexedDB()
  const mem = createMemoryFiles()
  const store = createFileStore(mem.files, createBrowserStore(stub.idb))
  await store.save({ id: 'old', name: 'Old', job: null, bytes: new Uint8Array([1]), expectedRevision: 0, updatedAt: 100 })
  await store.save({ id: 'mid', name: 'Mid', job: null, bytes: new Uint8Array([2]), expectedRevision: 0, updatedAt: 200 })

  // Autosave finishes after scan() saw old.1.100.json and before readMeta reads it, moving 'old' to the top of the order.
  const baseRead = mem.files.read
  let raced = false
  mem.files.read = async name => {
    if (name === 'old.1.100.json' && !raced) {
      raced = true
      await store.save({ id: 'old', name: 'Old Updated', job: 'flyer', bytes: new Uint8Array([9]), expectedRevision: 1, updatedAt: 300 })
    }
    return baseRead(name)
  }
  const rows = await store.list()
  mem.files.read = baseRead
  expect(rows.map(r => [r.id, r.name, r.revision])).toEqual([['old', 'Old Updated', 2], ['mid', 'Mid', 1]])
  expect(log).not.toHaveBeenCalled()

  // Also works when listing a single design (must not falsely report empty "No saved designs yet").
  const singleMem = createMemoryFiles()
  const singleStore = createFileStore(singleMem.files, createBrowserStore(createStubIndexedDB().idb))
  await singleStore.save({ id: 'only', name: 'V1', job: null, bytes: new Uint8Array([1]), expectedRevision: 0, updatedAt: 10 })
  const baseSingleRead = singleMem.files.read
  let singleRaced = false
  singleMem.files.read = async name => {
    if (name === 'only.1.10.json' && !singleRaced) {
      singleRaced = true
      await singleStore.save({ id: 'only', name: 'V2', job: null, bytes: new Uint8Array([2]), expectedRevision: 1, updatedAt: 20 })
    }
    return baseSingleRead(name)
  }
  expect((await singleStore.list({})).map(r => [r.id, r.name, r.revision])).toEqual([['only', 'V2', 2]])

  // A .json that stays missing on every read retries 3 times (4 scans, after one for whether all have moved), logs once, and leaves only that row out.
  let scans = 0
  const baseList = mem.files.list
  mem.files.list = async () => { scans++; return baseList() }
  mem.files.read = async name => name === 'mid.1.200.json' ? null : baseRead(name)
  log.mockClear()
  const afterExhausted = await store.list()
  expect(scans).toBe(5)
  expect(afterExhausted.map(r => r.id)).toEqual(['old'])
  expect(log).toHaveBeenCalledWith('design.storage.meta_read_failed')

  // A damaged .json leaves only its own row out without retrying.
  scans = 0
  mem.files.read = baseRead
  mem.entries.set('mid.1.200.json', { bytes: new TextEncoder().encode('{broken'), changed: 200 })
  log.mockClear()
  expect((await store.list()).map(r => r.id)).toEqual(['old'])
  expect(scans).toBe(2)
  expect(log).toHaveBeenCalledWith('design.storage.meta_read_failed')
})

test('list reads before ahead of files so a design migrating concurrently is never lost or duplicated', async () => {
  const stub = createStubIndexedDB()
  const before = createBrowserStore(stub.idb)
  await before.save({ id: 'migrating', name: 'Migrating', job: 'flyer', bytes: new Uint8Array([1, 2]), expectedRevision: 0, updatedAt: 100 })
  const mem = createMemoryFiles()
  const store = createFileStore(mem.files, before)

  // Case 1: migration commits and deletes from before right after files.list captures an empty snapshot.
  const baseList = mem.files.list
  let triggered = false
  mem.files.list = async () => {
    const snapshot = await baseList()
    if (!triggered) {
      triggered = true
      mem.files.list = baseList
      await store.move()
    }
    return snapshot
  }
  expect((await store.list()).map(r => r.id)).toEqual(['migrating'])
  expect(await before.list()).toEqual([])

  // Case 2: migration commits and deletes from before between before.list() and files.list() (deduplicated).
  mem.entries.delete('moved')
  await before.save({ id: 'migrating-2', name: 'Migrating 2', job: 'poster', bytes: new Uint8Array([3, 4]), expectedRevision: 0, updatedAt: 200 })
  const baseRows = before.list
  before.list = async page => {
    const rows = await baseRows(page)
    before.list = baseRows
    await store.move()
    return rows
  }
  expect((await store.list()).map(r => r.id)).toEqual(['migrating-2', 'migrating'])
})

test('move clears stale leftovers before migrating and continues migrating when leftover cleanup fails', async () => {
  vi.useFakeTimers()
  onTestFinished(() => { vi.useRealTimers() })
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  onTestFinished(() => log.mockRestore())
  vi.setSystemTime(10 * DAY_MS)

  // 1. Stale orphan occupies all remaining space until cleared before the first write.
  const stub = createStubIndexedDB()
  const before = createBrowserStore(stub.idb)
  await before.save({ id: 'doc', name: 'Doc', job: null, bytes: new Uint8Array([1, 2, 3]), expectedRevision: 0, updatedAt: 100 })
  const mem = createMemoryFiles()
  mem.entries.set('abandoned.1.50.fig', { bytes: new Uint8Array([9, 9, 9]), changed: 0 })
  const baseWrite = mem.files.write
  mem.files.write = async (name, file) => {
    if (mem.entries.has('abandoned.1.50.fig')) throw new Error('No space left')
    return baseWrite(name, file)
  }
  const store = createFileStore(mem.files, before)
  await store.move()
  expect(mem.entries.has('abandoned.1.50.fig')).toBe(false)
  expect(await before.list()).toEqual([])
  expect([...(await store.load('doc'))!.bytes]).toEqual([1, 2, 3])

  // 2. If clearing a stale leftover fails, the error is logged and migration still proceeds.
  const stub2 = createStubIndexedDB()
  const before2 = createBrowserStore(stub2.idb)
  await before2.save({ id: 'doc2', name: 'Doc 2', job: null, bytes: new Uint8Array([4, 5]), expectedRevision: 0, updatedAt: 200 })
  const mem2 = createMemoryFiles()
  mem2.entries.set('stuck.1.50.fig', { bytes: new Uint8Array([8]), changed: 0 })
  mem2.failNextRemove = new Error('Busy')
  log.mockClear()
  const store2 = createFileStore(mem2.files, before2)
  await store2.move()
  expect(log).toHaveBeenCalledWith('design.storage.cleanup_failed', expect.any(Error))
  expect(await before2.list()).toEqual([])
  expect([...(await store2.load('doc2'))!.bytes]).toEqual([4, 5])
})

test('without navigator.locks, two store instances in the same page still serialize saves for the same design', async () => {
  setProcessLocks(undefined)
  onTestFinished(() => { vi.unstubAllGlobals() })

  const stub = createStubIndexedDB()
  const before = createBrowserStore(stub.idb)
  const mem = createMemoryFiles()
  const storeA = createFileStore(mem.files, before)
  const storeB = createFileStore(mem.files, before)

  const [a, b] = await Promise.all([
    storeA.save({ id: 'shared-fallback', name: 'A', job: null, bytes: new Uint8Array([1]), expectedRevision: 0, updatedAt: 10 }),
    storeB.save({ id: 'shared-fallback', name: 'B', job: null, bytes: new Uint8Array([2]), expectedRevision: 0, updatedAt: 20 }),
  ])
  expect([a.status, b.status].sort()).toEqual(['conflict', 'saved'])
  const winner = a.status === 'saved' ? a : (b as Extract<typeof b, { status: 'saved' }>)
  expect((await storeA.load('shared-fallback'))?.meta).toEqual(winner.meta)
})

test('save stores updatedAt as a whole number of at least 0 so replacement versions remain loadable and listed', async () => {
  const stub = createStubIndexedDB()
  const mem = createMemoryFiles()
  const store = createFileStore(mem.files, createBrowserStore(stub.idb))
  await store.save({ id: 'ts', name: 'Init', job: null, bytes: new Uint8Array([1]), expectedRevision: 0, updatedAt: 100 })

  const frac = await store.save({ id: 'ts', name: 'Frac', job: null, bytes: new Uint8Array([2]), expectedRevision: 1, updatedAt: 123.75 })
  expect(frac).toEqual({ status: 'saved', meta: { id: 'ts', name: 'Frac', job: null, updatedAt: 123, revision: 2 } })
  expect((await store.load('ts'))?.meta).toEqual(frac.status === 'saved' ? frac.meta : null)
  expect((await store.list()).map(r => [r.id, r.updatedAt])).toEqual([['ts', 123]])

  const neg = await store.save({ id: 'ts', name: 'Neg', job: null, bytes: new Uint8Array([3]), expectedRevision: 2, updatedAt: -42 })
  expect(neg).toEqual({ status: 'saved', meta: { id: 'ts', name: 'Neg', job: null, updatedAt: 0, revision: 3 } })
  expect((await store.load('ts'))?.meta).toEqual(neg.status === 'saved' ? neg.meta : null)
  expect((await store.list()).map(r => [r.id, r.updatedAt])).toEqual([['ts', 0]])

  const nan = await store.save({ id: 'ts', name: 'NaN', job: null, bytes: new Uint8Array([4]), expectedRevision: 3, updatedAt: Number.NaN })
  expect(nan.status).toBe('saved')
  if (nan.status === 'saved') {
    expect(Number.isSafeInteger(nan.meta.updatedAt) && nan.meta.updatedAt >= 0).toBe(true)
    expect((await store.load('ts'))?.meta).toEqual(nan.meta)
    expect((await store.list()).map(r => r.id)).toEqual(['ts'])
  }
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

test('move removes an equal revision from before only when its .json and .fig match byte-for-byte, rewriting missing or damaged ones', async () => {
  const enc = new TextEncoder()
  const seedMeta = { id: 'doc', name: 'Doc', job: 'flyer' as const, updatedAt: 100 }
  const seedBytes = new Uint8Array([1, 2, 3])
  const seedPreview = new Uint8Array([9, 8])
  const validJson = enc.encode(JSON.stringify({ name: seedMeta.name, job: seedMeta.job }))

  async function setupEqual() {
    const before = createBrowserStore(createStubIndexedDB().idb)
    await before.save({ ...seedMeta, bytes: seedBytes, expectedRevision: 0 })
    await before.savePreview('doc', 1, seedPreview)
    const mem = createMemoryFiles()
    return { before, mem, store: createFileStore(mem.files, before) }
  }

  // 1. Equal version's .fig is gone: move rewrites it instead of deleting before.
  {
    const { before, mem, store } = await setupEqual()
    mem.entries.set('doc.1.100.json', { bytes: validJson.slice(), changed: 100 })
    expect(await before.load('doc')).not.toBeNull()
    expect(mem.entries.has('doc.1.100.fig')).toBe(false)
    await store.move()
    expect(await before.list()).toEqual([])
    expect(mem.entries.has('doc.1.100.fig')).toBe(true)
    expect((await store.load('doc'))?.meta).toEqual({ ...seedMeta, revision: 1 })
    expect([...(await store.load('doc'))!.bytes]).toEqual([1, 2, 3])
    expect(await store.readPreview('doc', 1)).toEqual(seedPreview)
  }

  // 2. Equal version's .json is damaged (same or higher timestamp): move rewrites it instead of deleting before.
  {
    const { before, mem, store } = await setupEqual()
    mem.entries.set('doc.1.100.fig', { bytes: seedBytes.slice(), changed: 100 })
    mem.entries.set('doc.1.100.json', { bytes: enc.encode('{broken'), changed: 100 })
    await store.move()
    expect(await before.list()).toEqual([])
    expect((await store.load('doc'))?.meta).toEqual({ ...seedMeta, revision: 1 })
    expect([...(await store.load('doc'))!.bytes]).toEqual([1, 2, 3])
  }
  {
    const { before, mem, store } = await setupEqual()
    mem.entries.set('doc.1.200.json', { bytes: enc.encode('{broken'), changed: 200 })
    await store.move()
    expect(await before.list()).toEqual([])
    expect(mem.entries.has('doc.1.200.json')).toBe(false)
    expect((await store.load('doc'))?.meta).toEqual({ ...seedMeta, revision: 1 })
    expect([...(await store.load('doc'))!.bytes]).toEqual([1, 2, 3])
  }

  // 3. Equal version's .fig differs: move rewrites it.
  {
    const { before, mem, store } = await setupEqual()
    mem.entries.set('doc.1.100.fig', { bytes: new Uint8Array([9, 9, 9]), changed: 100 })
    mem.entries.set('doc.1.100.json', { bytes: validJson.slice(), changed: 100 })
    await store.move()
    expect(await before.list()).toEqual([])
    expect([...(await store.load('doc'))!.bytes]).toEqual([1, 2, 3])
  }

  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  onTestFinished(() => log.mockRestore())

  // Not read for a moment: both copies stay as they are, so the design opens also once the page's own storage is gone.
  for (const unread of ['doc.1.100.json', 'doc.1.100.fig']) {
    const { before, mem, store } = await setupEqual()
    mem.entries.set('doc.1.100.fig', { bytes: seedBytes.slice(), changed: 100 })
    mem.entries.set('doc.1.100.json', { bytes: validJson.slice(), changed: 100 })
    const baseRead = mem.files.read
    let failed = false
    mem.files.read = async name => {
      if (name === unread && !failed) { failed = true; throw new Error('Read error') }
      return baseRead(name)
    }
    await store.move()
    expect(failed).toBe(true)
    expect([mem.writes, mem.removes]).toEqual([[], []])
    expect(await before.list()).toHaveLength(1)
    const cleared = createFileStore(mem.files, createBrowserStore(createStubIndexedDB().idb))
    expect((await cleared.list()).map(({ name }) => name)).toEqual(['Doc'])
    expect([...(await cleared.load('doc'))!.bytes]).toEqual([1, 2, 3])
    await store.move()
    expect([mem.writes, mem.removes]).toEqual([['moved'], []])
    expect(await before.list()).toEqual([])
  }

  // Damaged, and no room to write it anew: the design still opens, from before, and the next move brings it over.
  {
    const { before, mem, store } = await setupEqual()
    mem.entries.set('doc.1.100.fig', { bytes: new Uint8Array([9, 9, 9]), changed: 100 })
    mem.entries.set('doc.1.100.json', { bytes: validJson.slice(), changed: 100 })
    mem.failNextWrite = new Error('No room')
    await store.move()
    expect(await before.list()).toHaveLength(1)
    expect((await store.list()).map(({ name }) => name)).toEqual(['Doc'])
    expect([...(await store.load('doc'))!.bytes]).toEqual([1, 2, 3])
    await store.move()
    expect(await before.list()).toEqual([])
    expect([...(await store.load('doc'))!.bytes]).toEqual([1, 2, 3])
  }

  // 4. Both .json and .fig are whole and match: verifies both, writes neither, removes before.
  {
    const { before, mem, store } = await setupEqual()
    mem.entries.set('doc.1.100.fig', { bytes: seedBytes.slice(), changed: 100 })
    mem.entries.set('doc.1.100.json', { bytes: validJson.slice(), changed: 100 })
    mem.reads.length = 0
    mem.writes.length = 0
    await store.move()
    expect(mem.reads).toEqual(['doc.1.100.json', 'doc.1.100.fig'])
    expect(mem.writes).toEqual(['moved'])
    expect(await before.list()).toEqual([])
    expect([...(await store.load('doc'))!.bytes]).toEqual([1, 2, 3])
  }

  // 5. Higher revision among files stays untouched and before is removed.
  {
    const { before, mem, store } = await setupEqual()
    mem.entries.set('doc.2.200.fig', { bytes: new Uint8Array([4, 5]), changed: 200 })
    mem.entries.set('doc.2.200.json', { bytes: enc.encode(JSON.stringify({ name: 'Newer', job: 'poster' })), changed: 200 })
    mem.writes.length = 0
    await store.move()
    expect(mem.writes).toEqual(['moved'])
    expect(await before.list()).toEqual([])
    expect((await store.load('doc'))?.meta).toEqual({ id: 'doc', name: 'Newer', job: 'poster', updatedAt: 200, revision: 2 })
    expect([...(await store.load('doc'))!.bytes]).toEqual([4, 5])
  }
})

test('move logs preview read or write failures and still moves the design without a preview', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  onTestFinished(() => log.mockRestore())

  // 1. Reading the preview from before fails.
  {
    const before = createBrowserStore(createStubIndexedDB().idb)
    await before.save({ id: 'doc', name: 'Doc', job: 'flyer', bytes: new Uint8Array([1, 2, 3]), expectedRevision: 0, updatedAt: 100 })
    await before.savePreview('doc', 1, new Uint8Array([9, 8]))
    before.readPreview = async () => { throw new Error('Preview read failed') }
    const mem = createMemoryFiles()
    const store = createFileStore(mem.files, before)

    log.mockClear()
    await store.move()
    expect(log).toHaveBeenCalledWith('design.storage.preview_move_failed', expect.any(Error))
    expect(await before.list()).toEqual([])
    expect([...(await store.load('doc'))!.bytes]).toEqual([1, 2, 3])
    expect(await store.readPreview('doc', 1)).toBeNull()
  }

  // 2. Writing the preview .png fails.
  {
    const before = createBrowserStore(createStubIndexedDB().idb)
    await before.save({ id: 'doc', name: 'Doc', job: 'poster', bytes: new Uint8Array([4, 5, 6]), expectedRevision: 0, updatedAt: 200 })
    await before.savePreview('doc', 1, new Uint8Array([7, 7]))
    const mem = createMemoryFiles()
    const baseWrite = mem.files.write
    mem.files.write = async (name, file) => {
      if (name.endsWith('.png')) throw new Error('Preview write failed')
      return baseWrite(name, file)
    }
    const store = createFileStore(mem.files, before)

    log.mockClear()
    await store.move()
    expect(log).toHaveBeenCalledWith('design.storage.preview_move_failed', expect.any(Error))
    expect(await before.list()).toEqual([])
    expect(mem.entries.has('doc.1.200.png')).toBe(false)
    expect([...(await store.load('doc'))!.bytes]).toEqual([4, 5, 6])
    expect(await store.readPreview('doc', 1)).toBeNull()
  }
})

test('move reclaims .png and .fig when writing .json or verifying .fig fails, but keeps committed files if before.remove fails', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  onTestFinished(() => log.mockRestore())

  async function setupOne() {
    const before = createBrowserStore(createStubIndexedDB().idb)
    await before.save({ id: 'doc', name: 'Doc', job: 'flyer', bytes: new Uint8Array([1, 2, 3]), expectedRevision: 0, updatedAt: 100 })
    await before.savePreview('doc', 1, new Uint8Array([9, 8]))
    const mem = createMemoryFiles()
    return { before, mem, store: createFileStore(mem.files, before) }
  }

  // 1. Writing .json fails: .png and .fig from this try are removed, and before still holds the design whole.
  {
    const { before, mem, store } = await setupOne()
    const baseWrite = mem.files.write
    mem.files.write = async (name, file) => {
      if (name === 'doc.1.100.json') throw new Error('No space left')
      return baseWrite(name, file)
    }
    await store.move()
    expect(mem.writes).toEqual(['doc.1.100.fig', 'doc.1.100.png'])
    expect([...mem.entries.keys()]).toEqual([])
    expect([...(await before.load('doc'))!.bytes]).toEqual([1, 2, 3])
    expect(await before.readPreview('doc', 1)).toEqual(new Uint8Array([9, 8]))
  }

  // 2. If removing .png fails during rollback, .fig is still removed.
  {
    const { before, mem, store } = await setupOne()
    const baseWrite = mem.files.write
    mem.files.write = async (name, file) => {
      if (name === 'doc.1.100.json') throw new Error('No space left')
      return baseWrite(name, file)
    }
    const baseRemove = mem.files.remove
    mem.files.remove = async name => {
      if (name === 'doc.1.100.png') throw new Error('Busy')
      return baseRemove(name)
    }
    await store.move()
    expect(mem.entries.has('doc.1.100.fig')).toBe(false)
    expect([...(await before.load('doc'))!.bytes]).toEqual([1, 2, 3])
  }

  // 3. Mismatched .fig read-back also removes the written .fig.
  {
    const { before, mem, store } = await setupOne()
    mem.corruptNextRead = true
    await store.move()
    expect([...mem.entries.keys()]).toEqual([])
    expect([...(await before.load('doc'))!.bytes]).toEqual([1, 2, 3])
  }

  // 4. before.remove fails after .json was written: files stay intact and load.
  {
    const { before, mem, store } = await setupOne()
    before.remove = async () => { throw new Error('IndexedDB busy') }
    await store.move()
    expect([...mem.entries.keys()].sort()).toEqual(['doc.1.100.fig', 'doc.1.100.json', 'doc.1.100.png'])
    expect([...(await store.load('doc'))!.bytes]).toEqual([1, 2, 3])
    expect(await store.readPreview('doc', 1)).toEqual(new Uint8Array([9, 8]))
  }
})

test('move clears old leftovers under the design lock after re-checking that the file still belongs to no version', async () => {
  const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(10 * DAY_MS)
  onTestFinished(() => nowSpy.mockRestore())

  const before = createBrowserStore(createStubIndexedDB().idb)
  const mem = createMemoryFiles()
  mem.entries.set('orphan.1.50.fig', { bytes: new Uint8Array([9]), changed: 0 })
  mem.entries.set('saved.1.100.fig', { bytes: new Uint8Array([1, 2, 3]), changed: 0 })

  const scannedFirst = defer()
  const baseList = mem.files.list
  let lists = 0
  mem.files.list = async () => {
    const out = await baseList()
    if (++lists === 1) scannedFirst.resolve()
    return out
  }

  const heldOnRemove = new Map<string, string[]>()
  const baseRemove = mem.files.remove
  mem.files.remove = async name => {
    const held = (await navigator.locks.query()).held?.map(l => l.name ?? '') ?? []
    heldOnRemove.set(name, held)
    return baseRemove(name)
  }

  const store = createFileStore(mem.files, before)
  let moving!: Promise<void>
  await navigator.locks.request('hubnx-design:design:saved', async () => {
    moving = store.move()
    await scannedFirst.promise
    await vi.waitFor(() => expect(mem.entries.has('orphan.1.50.fig')).toBe(false), { timeout: 10_000 })
    // Must wait for the design lock instead of removing saved.1.100.fig while it is held.
    expect(mem.entries.has('saved.1.100.fig')).toBe(true)
    await vi.waitFor(
      async () => expect((await navigator.locks.query()).pending).toContainEqual(expect.objectContaining({ name: 'hubnx-design:design:saved' })),
      { timeout: 10_000 },
    )
    mem.entries.set('saved.1.100.json', {
      bytes: new TextEncoder().encode(JSON.stringify({ name: 'Saved', job: null })),
      changed: 10 * DAY_MS,
    })
  })
  await moving

  expect(heldOnRemove.get('orphan.1.50.fig')).toContain('hubnx-design:design:orphan')
  expect(mem.entries.has('saved.1.100.fig')).toBe(true)
  expect((await store.load('saved'))?.meta).toEqual({ id: 'saved', name: 'Saved', job: null, updatedAt: 100, revision: 1 })
  expect([...(await store.load('saved'))!.bytes]).toEqual([1, 2, 3])
})

test('readPreview re-scans files when the first scan missed a design that moved out of before in the meantime', async () => {
  const before = createBrowserStore(createStubIndexedDB().idb)
  await before.save({ id: 'doc', name: 'Doc', job: 'flyer', bytes: new Uint8Array([1, 2]), expectedRevision: 0, updatedAt: 100 })
  await before.savePreview('doc', 1, new Uint8Array([7, 8, 9]))
  expect(await before.readPreview('doc', 1)).toEqual(new Uint8Array([7, 8, 9]))

  const mem = createMemoryFiles()
  const store = createFileStore(mem.files, before)

  const baseReadPreview = before.readPreview.bind(before)
  let movedInGap = false
  before.readPreview = async (id, revision, signal) => {
    if (!movedInGap) {
      movedInGap = true
      await store.move()
    }
    return baseReadPreview(id, revision, signal)
  }

  expect(await store.readPreview('doc', 1)).toEqual(new Uint8Array([7, 8, 9]))
  expect(await before.list()).toEqual([])

  // If a newer revision was saved in the gap, a stale revision preview request still returns null.
  mem.entries.clear()
  await before.save({ id: 'doc2', name: 'Doc 2', job: null, bytes: new Uint8Array([3]), expectedRevision: 0, updatedAt: 100 })
  await before.savePreview('doc2', 1, new Uint8Array([5, 5]))
  let savedInGap = false
  before.readPreview = async (id, revision, signal) => {
    if (!savedInGap) {
      savedInGap = true
      await store.save({ id: 'doc2', name: 'Doc 2 v2', job: null, bytes: new Uint8Array([4]), expectedRevision: 1, updatedAt: 200 })
      await store.savePreview('doc2', 2, new Uint8Array([6, 6]))
    }
    return baseReadPreview(id, revision, signal)
  }
  expect(await store.readPreview('doc2', 1)).toBeNull()
  expect(savedInGap).toBe(true)
})

test('once nothing is left in the page’s own storage it isn’t asked again, since a full phone can’t even open it', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  onTestFinished(() => log.mockRestore())
  const before = createBrowserStore(createStubIndexedDB().idb), mem = createMemoryFiles()
  const design = { id: 'doc', name: 'Doc', job: 'flyer' as const, bytes: new Uint8Array([1, 2, 3]), expectedRevision: 0, updatedAt: 100 }
  await before.save(design)
  await before.savePreview('doc', 1, new Uint8Array([9, 8]))
  const onFullPhone = () => createFileStore(mem.files, createBrowserStore({
    open() { throw new DOMException('Encountered full disk while opening backing store', 'QuotaExceededError') },
  } as unknown as IDBFactory))

  // What hasn't moved is still there: the list fails, instead of leaving it out.
  await onFullPhone().move()
  mem.failNextWrite = new Error('No space left')
  await createFileStore(mem.files, before).move()
  expect([...mem.entries.keys()]).toEqual([])
  await expect(onFullPhone().list()).rejects.toThrow('full disk')

  await createFileStore(mem.files, before).move()
  log.mockClear()
  const store = onFullPhone()
  await store.move()
  expect([...(await store.load('doc'))!.bytes]).toEqual([1, 2, 3])
  expect(await store.readPreview('doc', 1)).toEqual(new Uint8Array([9, 8]))
  expect(await store.load('none')).toBeNull()
  expect(await store.readPreview('none', 1)).toBeNull()
  await store.savePreview('none', 1, new Uint8Array([7]))
  expect((await store.save({ ...design, id: 'new', name: 'New', updatedAt: 200 })).status).toBe('saved')
  expect((await store.list()).map(({ name }) => name)).toEqual(['New', 'Doc'])
  expect((await store.list({ query: 'do' })).map(({ name }) => name)).toEqual(['Doc'])
  expect(log).not.toHaveBeenCalled()
})
