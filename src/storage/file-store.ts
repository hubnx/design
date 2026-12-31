import { inTime, RECENT_PAGE_SIZE, type BrowserStore, type createBrowserStore, type DesignMeta } from './browser-store.ts'

/** The app's own folder. A write stores the whole file or nothing, and what stood under its name stays until then. */
export interface Files {
  list(): Promise<{ name: string; size: number; changed: number }[]>
  /** Null when there is none of that name. */
  read(name: string): Promise<Uint8Array<ArrayBuffer> | null>
  write(name: string, bytes: Uint8Array): Promise<void>
  remove(name: string): Promise<void>
}

const DAY_MS = 86_400_000
const LIST_RETRIES = 3
const VALID_ID = /^[A-Za-z0-9_-]{1,64}$/
const FILE_NAME = /^([A-Za-z0-9_-]{1,64})\.([1-9]\d*)\.(0|[1-9]\d*)\.(fig|png|json)$/
/** Stands there once nothing is left in the page's own storage. That isn't asked again: a full phone can't even open it. */
const MOVED = 'moved'
const fallbackLocks = new Map<string, Promise<void>>()

interface ParsedFile {
  name: string; stem: string; id: string; revision: number; updatedAt: number; ext: 'fig' | 'png' | 'json'; changed: number
}

function scanEntries(entries: { name: string; changed: number }[]) {
  const parsed: ParsedFile[] = []
  const latest = new Map<string, ParsedFile>()
  for (const { name, changed } of entries) {
    const m = FILE_NAME.exec(name)
    if (!m) continue
    const revision = Number(m[2]), updatedAt = Number(m[3])
    if (!Number.isSafeInteger(revision) || !Number.isSafeInteger(updatedAt)) continue
    const file: ParsedFile = { name, stem: `${m[1]}.${m[2]}.${m[3]}`, id: m[1], revision, updatedAt, ext: m[4] as ParsedFile['ext'], changed }
    parsed.push(file)
    if (file.ext !== 'json') continue
    const prev = latest.get(file.id)
    if (!prev || revision > prev.revision || (revision === prev.revision && updatedAt > prev.updatedAt)) latest.set(file.id, file)
  }
  return { parsed, latest }
}

function withLock<T>(id: string, work: () => Promise<T>): Promise<T> {
  const webLocks = globalThis.navigator?.locks
  // Wrap in an async callback so a synchronous throw cannot leave a Web Lock held.
  if (webLocks?.request) return webLocks.request(`hubnx-design:design:${id}`, async () => await work())
  const prev = fallbackLocks.get(id) ?? Promise.resolve()
  const run = prev.then(work, work)
  const tail = run.then(() => undefined, () => undefined)
  fallbackLocks.set(id, tail)
  void tail.finally(() => { if (fallbackLocks.get(id) === tail) fallbackLocks.delete(id) })
  return run
}

const compareRecent = (a: { updatedAt: number; id: string }, b: { updatedAt: number; id: string }) =>
  b.updatedAt - a.updatedAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
const jsonFirst = (a: ParsedFile, b: ParsedFile) => Number(b.ext === 'json') - Number(a.ext === 'json')
const wholeTimestamp = (value: number | undefined) =>
  Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(value !== undefined && Number.isFinite(value) ? value : Date.now())))
const jsonBytes = ({ name, job }: Pick<DesignMeta, 'name' | 'job'>) => new TextEncoder().encode(JSON.stringify({ name, job }))
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.byteLength === b.byteLength && a.every((byte, i) => byte === b[i])

export function createFileStore(files: Files, before: ReturnType<typeof createBrowserStore>): BrowserStore & { move(): Promise<void> } {
  let moving: Promise<void> | null = null
  const scan = async () => {
    const entries = await files.list()
    return { ...scanEntries(entries), moved: entries.some(({ name }) => name === MOVED) }
  }

  async function readMeta(version: ParsedFile): Promise<DesignMeta | null> {
    const bytes = await files.read(`${version.stem}.json`)
    if (!bytes) return null
    let parsed: { name?: unknown; job?: unknown } | null = null
    try { parsed = JSON.parse(new TextDecoder().decode(bytes)) } catch { /* validated below */ }
    if (!parsed || typeof parsed !== 'object' || typeof parsed.name !== 'string' || (parsed.job !== null && typeof parsed.job !== 'string')) {
      throw new Error('Design metadata couldn’t be read.')
    }
    return { id: version.id, name: parsed.name, job: parsed.job as DesignMeta['job'], updatedAt: version.updatedAt, revision: version.revision }
  }

  /** Fails when a file can't be read just now, which says nothing against it: only one that was read and differs is thrown away. */
  async function matchesVersion(version: ParsedFile, expectedJson: Uint8Array, expectedFig: Uint8Array) {
    const json = await files.read(`${version.stem}.json`)
    if (!json || !sameBytes(expectedJson, json)) return false
    const fig = await files.read(`${version.stem}.fig`)
    return !!fig && sameBytes(expectedFig, fig)
  }

  async function runMove() {
    const stale = (list: ParsedFile[], current: Map<string, ParsedFile>, now: number) =>
      list.filter(f => current.get(f.id)?.stem !== f.stem && now - f.changed > DAY_MS)
    try {
      const { parsed, latest } = await scan()
      for (const id of new Set(stale(parsed, latest, Date.now()).map(f => f.id))) {
        try {
          await withLock(id, async () => {
            const fresh = await scan()
            for (const file of stale(fresh.parsed, fresh.latest, Date.now()).filter(f => f.id === id).sort(jsonFirst)) {
              try { await files.remove(file.name) } catch (error) { console.error('design.storage.cleanup_failed', error) }
            }
          })
        } catch (error) { console.error('design.storage.cleanup_failed', error) }
      }
    } catch (error) { console.error('design.storage.cleanup_failed', error) }

    let rows: DesignMeta[]
    try {
      if ((await scan()).moved) return
      rows = await before.list()
    } catch (error) { console.error('design.storage.move_failed', error); return }

    for (const row of rows) {
      if (!VALID_ID.test(row.id)) continue
      try {
        await withLock(row.id, async () => {
          const stored = await before.load(row.id)
          if (!stored) return
          const { meta, bytes } = stored
          const existing = (await scan()).latest.get(row.id)
          const expectedJson = jsonBytes(meta)
          if (existing && (existing.revision > meta.revision
            || (existing.revision === meta.revision && await matchesVersion(existing, expectedJson, bytes)))) {
            await before.remove(meta.id, meta.revision)
            return
          }
          // That one isn't whole: until it is written anew, the design opens from where it was before.
          if (existing?.revision === meta.revision) await files.remove(existing.name)
          const stem = `${meta.id}.${meta.revision}.${wholeTimestamp(meta.updatedAt)}`
          const toReclaim = [`${stem}.fig`]
          try {
            await files.write(`${stem}.fig`, bytes)
            const readBack = await files.read(`${stem}.fig`)
            if (!readBack || !sameBytes(bytes, readBack)) throw new Error('Moved design did not match.')
            try {
              const preview = await before.readPreview(meta.id, meta.revision)
              if (preview) { toReclaim.unshift(`${stem}.png`); await files.write(`${stem}.png`, preview) }
            } catch (error) { console.error('design.storage.preview_move_failed', error) }
            await files.write(`${stem}.json`, expectedJson)
          } catch (error) {
            for (const name of toReclaim) try { await files.remove(name) } catch (err) { console.error('design.storage.cleanup_failed', err) }
            throw error
          }
          await before.remove(meta.id, meta.revision)
        })
      } catch (error) { console.error('design.storage.move_failed', error) }
    }
    try { if (!(await before.list()).length) await files.write(MOVED, new Uint8Array()) } catch (error) { console.error('design.storage.move_failed', error) }
  }

  return {
    load(id) {
      if (!VALID_ID.test(id)) return Promise.resolve(null)
      return withLock(id, async () => {
        const { latest, moved } = await scan(), current = latest.get(id)
        if (!current) return moved ? null : before.load(id)
        const meta = await readMeta(current)
        if (!meta) throw new Error('Design metadata is missing.')
        const fig = await files.read(`${current.stem}.fig`)
        if (!fig) throw new Error('Design file is missing.')
        return { meta, bytes: fig }
      })
    },
    save(input) {
      if (!VALID_ID.test(input.id)) return Promise.reject(new Error('Invalid design id.'))
      return withLock(input.id, async () => {
        const { parsed, latest, moved } = await scan()
        const current = latest.get(input.id)
        const beforeRevision = current || moved ? 0 : (await before.load(input.id))?.meta.revision ?? 0
        const currentRevision = current?.revision ?? beforeRevision
        if (currentRevision !== input.expectedRevision) return { status: 'conflict' as const, currentRevision }
        const meta: DesignMeta = {
          id: input.id, name: input.name, job: input.job, updatedAt: wholeTimestamp(input.updatedAt), revision: currentRevision + 1,
        }
        const stem = `${meta.id}.${meta.revision}.${meta.updatedAt}`
        await files.write(`${stem}.fig`, input.bytes)
        try { await files.write(`${stem}.json`, jsonBytes(meta)) } catch (error) {
          // The next try has a name of its own, and needs this one's room.
          try { await files.remove(`${stem}.fig`) } catch (err) { console.error('design.storage.cleanup_failed', err) }
          throw error
        }
        // Remove older .json first so a partial cleanup never leaves a version whose .fig is gone.
        const older = parsed.filter(f => f.id === input.id && f.revision < meta.revision).sort(jsonFirst)
        try { for (const file of older) await files.remove(file.name) } catch { console.error('design.storage.cleanup_failed') }
        if (beforeRevision) {
          try { await before.remove(input.id, beforeRevision) } catch { console.error('design.storage.cleanup_failed') }
        }
        return { status: 'saved' as const, meta }
      })
    },
    list(page) {
      const query = page?.query?.trim().toLowerCase() ?? ''
      const limit = page ? RECENT_PAGE_SIZE + 1 : Infinity
      const after = page?.after && { updatedAt: page.after[0], id: page.after[1] }
      return inTime(async stop => {
        // Ask before first so a design moved to files and removed from before stays visible in at least one read.
        const beforeRows = (await scan()).moved ? [] : (await before.list()).filter(row =>
          (!after || compareRecent(row, after) > 0) && (!query || row.name.toLowerCase().includes(query)),
        )
        stop.throwIfAborted()
        attempt: for (let retry = 0; ; retry++) {
          const { latest } = await scan()
          stop.throwIfAborted()
          const candidates: (DesignMeta | ParsedFile)[] = beforeRows.filter(row => !latest.has(row.id))
          for (const version of latest.values()) if (!after || compareRecent(version, after) > 0) candidates.push(version)
          candidates.sort(compareRecent)
          const rows: DesignMeta[] = []
          for (const item of candidates) {
            if (rows.length >= limit) break
            stop.throwIfAborted()
            if (!('stem' in item)) { rows.push(item); continue }
            try {
              const meta = await readMeta(item)
              stop.throwIfAborted()
              if (!meta) {
                if (retry < LIST_RETRIES) continue attempt
                console.error('design.storage.meta_read_failed')
                continue
              }
              if (!query || meta.name.toLowerCase().includes(query)) rows.push(meta)
            } catch { if (stop.aborted) throw stop.reason; console.error('design.storage.meta_read_failed') }
          }
          return rows
        }
      }, page?.signal)
    },
    readPreview(id, revision, signal) {
      return inTime(async stop => {
        if (!VALID_ID.test(id)) return null
        const { latest, moved } = await scan()
        let current = latest.get(id)
        stop.throwIfAborted()
        if (!current) {
          if (moved) return null
          const legacy = await before.readPreview(id, revision, stop)
          if (legacy) return legacy
          stop.throwIfAborted()
          current = (await scan()).latest.get(id)
          stop.throwIfAborted()
          if (!current) return null
        }
        if (current.revision !== revision) return null
        const png = await files.read(`${current.stem}.png`)
        stop.throwIfAborted()
        return png
      }, signal)
    },
    savePreview(id, revision, png) {
      if (!VALID_ID.test(id)) return Promise.resolve()
      return withLock(id, () => inTime(async stop => {
        const { latest, moved } = await scan(), current = latest.get(id)
        stop.throwIfAborted()
        if (!current) return moved ? undefined : before.savePreview(id, revision, png)
        if (current.revision !== revision) return
        await files.write(`${current.stem}.png`, png)
      }))
    },
    move: () => (moving ??= runMove().finally(() => { moving = null })),
  }
}
