import { describe, expect, test, vi } from 'vitest'
import { createViewController, FOLDS_STORAGE_KEY, VIEW_STORAGE_KEY } from './view.ts'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  const getItem = vi.fn((key: string) => data.get(key) ?? null)
  const setItem = vi.fn((key: string, value: string) => { data.set(key, value) })
  return { data, getItem, setItem }
}

describe('createViewController', () => {
  test('starts in Easy on first visit without writing, then persists an explicit wide choice across reload', () => {
    const storage = memoryStorage()
    const first = createViewController({ storage, width: 1280, height: 900 })
    expect(first.preferred).toBe('easy')
    expect(first.effective).toBe('easy')
    expect(first.canChoose).toBe(true)
    expect(storage.setItem).not.toHaveBeenCalled()

    first.choose('designer')
    expect(first.preferred).toBe('designer')
    expect(first.effective).toBe('designer')
    expect(storage.data.get(VIEW_STORAGE_KEY)).toBe('designer')

    const reloaded = createViewController({ storage, width: 1280, height: 900 })
    expect(reloaded.preferred).toBe('designer')
    expect(reloaded.effective).toBe('designer')
    first.dispose()
    reloaded.dispose()
  })

  test('logs storage denial once and keeps the session choice in memory', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const denied = {
      getItem: vi.fn(() => { throw new Error('SecurityError') }),
      setItem: vi.fn(() => { throw new Error('QuotaExceededError') }),
    }
    const view = createViewController({ storage: denied, width: 1280, height: 900 })
    expect(view.preferred).toBe('easy')
    view.choose('designer')
    view.setFolded('left', true)
    expect(view.preferred).toBe('designer')
    expect(view.effective).toBe('designer')
    expect(view.isFolded('left')).toBe(true)
    expect(errorSpy).toHaveBeenCalledTimes(1)
    expect(errorSpy).toHaveBeenCalledWith('design.view.storage_failed', expect.any(Error))
    view.dispose()
    errorSpy.mockRestore()
  })

  test('enforces both sides of 900 and 1280, sideways phone override and restoration without overwriting preference', () => {
    const storage = memoryStorage({ [VIEW_STORAGE_KEY]: 'designer' })
    const view = createViewController({ storage, width: 1280, height: 900 })
    expect(view.band).toBe('wide')
    expect(view.canChoose).toBe(true)
    expect(view.effective).toBe('designer')
    expect(view.isFolded('right')).toBe(false)

    // 1279: medium band keeps Designer, folds Properties by default.
    view.setViewport(1279, 900)
    expect(view.band).toBe('medium')
    expect(view.canChoose).toBe(true)
    expect(view.effective).toBe('designer')
    expect(view.isFolded('right')).toBe(true)

    // 900: still medium band.
    view.setViewport(900, 900)
    expect(view.band).toBe('medium')
    expect(view.effective).toBe('designer')

    // 899: forces Easy and hides the choice; ignoring choose while forced.
    view.setViewport(899, 900)
    expect(view.band).toBe('phone')
    expect(view.canChoose).toBe(false)
    expect(view.effective).toBe('easy')
    expect(view.preferred).toBe('designer')
    view.choose('easy')
    expect(view.preferred).toBe('designer')

    // Sideways phone (height < 500 and width > height) overrides even wide width.
    view.setViewport(1280, 499)
    expect(view.band).toBe('phone')
    expect(view.canChoose).toBe(false)
    expect(view.effective).toBe('easy')

    view.setViewport(900, 499)
    expect(view.band).toBe('phone')
    expect(view.effective).toBe('easy')

    // Restoring height >= 500 or widening restores Designer preference.
    view.setViewport(900, 500)
    expect(view.band).toBe('medium')
    expect(view.canChoose).toBe(true)
    expect(view.effective).toBe('designer')

    view.setViewport(1280, 900)
    expect(view.band).toBe('wide')
    expect(view.effective).toBe('designer')

    // Temporary viewport changes never wrote a view preference.
    expect(storage.setItem).not.toHaveBeenCalled()
    view.dispose()
  })

  test('tracks folds independently by side, view and width band and restores them after temporary sheets', () => {
    const storage = memoryStorage()
    const view = createViewController({ storage, width: 1280, height: 900 })
    view.choose('designer')
    view.setFolded('left', true)
    view.setFolded('right', true)

    // Medium Designer band stays independent of wide Designer band.
    view.setViewport(1000, 900)
    expect(view.isFolded('left')).toBe(false)
    expect(view.isFolded('right')).toBe(true)
    view.setFolded('right', false)

    // Easy wide band stays independent of Designer wide band.
    view.setViewport(1280, 900)
    view.choose('easy')
    expect(view.isFolded('left')).toBe(false)
    expect(view.isFolded('right')).toBe(true)

    // Returning to Designer wide restores its saved folds.
    view.choose('designer')
    expect(view.isFolded('left')).toBe(true)
    expect(view.isFolded('right')).toBe(true)

    // Temporary sheet opens a folded side and restores the prior fold without changing saved preference.
    storage.setItem.mockClear()
    view.openSheet('right')
    expect(view.isFolded('right')).toBe(false)
    expect(storage.setItem).not.toHaveBeenCalled()
    view.closeSheet('right')
    expect(view.isFolded('right')).toBe(true)
    expect(storage.setItem).not.toHaveBeenCalled()

    // Reload preserves per-band folds.
    const reloaded = createViewController({ storage, width: 1280, height: 900 })
    expect(storage.data.has(FOLDS_STORAGE_KEY)).toBe(true)
    expect(reloaded.isFolded('left')).toBe(true)
    expect(reloaded.isFolded('right')).toBe(true)
    reloaded.setViewport(1000, 900)
    expect(reloaded.isFolded('left')).toBe(false)
    expect(reloaded.isFolded('right')).toBe(false)
    view.dispose()
    reloaded.dispose()
  })
})
