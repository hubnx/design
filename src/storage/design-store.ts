import { kept } from '@hubnx/phone'
import { createBrowserStore, type BrowserStore } from './browser-store.ts'
import { createFileStore } from './file-store.ts'

export interface DesignStore extends BrowserStore {
  /** Whether what it keeps stays: a phone short of space clears what a page keeps, but never an app's own files. */
  lasting?: boolean
  /** Brings over what the phone app's first version kept in the page. */
  move?(): Promise<void>
}

/** Where this app keeps its designs: the phone app in files of its own, a browser in its storage. */
export function createDesignStore(): DesignStore {
  const browser = createBrowserStore()
  return import.meta.env.PHONE && kept ? { ...createFileStore(kept, browser), lasting: true } : browser
}
