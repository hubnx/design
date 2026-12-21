import { onTestFinished, vi } from 'vitest'

export function appearanceBrowser() {
  const attributes = new Map<string, string>()
  const documentElement = {
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    removeAttribute: (name: string) => attributes.delete(name),
  }
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  }
  vi.stubGlobal('document', { documentElement })
  vi.stubGlobal('localStorage', storage)
  onTestFinished(() => { vi.unstubAllGlobals() })
  return {
    storage, attributes, documentElement,
    saved: () => JSON.parse(storage.getItem('hubnx-design:appearance') ?? 'null'),
    root: () => Object.fromEntries(attributes),
  }
}
