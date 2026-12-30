import { kept } from '@hubnx/phone'
import { createBrowserStore, type BrowserStore } from './browser-store.ts'
import { createFileStore } from './file-store.ts'

/** Whether this app keeps designs as files of its own. A phone short of space clears what a page keeps, but never those. */
export const keepsFiles = !!import.meta.env.PHONE && !!kept

/** Where this app keeps its designs. `move` brings over what the phone app's first version kept in the page. */
export function createDesignStore(): BrowserStore & { move?(): Promise<void> } {
  const browser = createBrowserStore()
  return import.meta.env.PHONE && kept ? createFileStore(kept, browser) : browser
}
