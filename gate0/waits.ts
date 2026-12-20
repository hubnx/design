import { errors, type Page } from 'playwright-core'

// Count an off-site call even if it fails or is still in flight when the network goes quiet.
export function trackRequests(page: Pick<Page, 'on'>, origin: string) {
  const site = new URL(origin).origin
  const offOrigin: string[] = []
  let quiet: NodeJS.Timeout | undefined
  page.on('request', (request) => {
    quiet?.refresh()
    const url = new URL(request.url())
    if (url.protocol !== 'data:' && url.protocol !== 'blob:' && url.origin !== site) offOrigin.push(request.url())
  })

  // Each measurement starts a fresh window after load or render.
  function waitForQuiet(): Promise<string[]> {
    return new Promise((resolve) => {
      quiet = setTimeout(finish, 1_000)
      const deadline = setTimeout(() => {
        console.warn('gate0.network_timeout')
        finish()
      }, 15_000)

      function finish() {
        clearTimeout(quiet)
        quiet = undefined
        clearTimeout(deadline)
        resolve([...offOrigin])
      }
    })
  }

  return waitForQuiet
}

// A missing change is a measurement. Keep the actual state in the report, but surface script errors.
export const changeTimeout = { timeout: 5_000 }
export function reportTimeout(error: unknown) {
  if (!(error instanceof errors.TimeoutError)) throw error
  console.warn('gate0.change_timeout', error.message)
}

export function waitForTap(page: Pick<Page, 'waitForFunction'>, selected: string[], edit?: { id: string; nextTapAt: number }) {
  return page.waitForFunction(({ selected, edit }) => {
    const state = (window as any).gate0.editor.state
    if (edit) {
      if (state.editingTextId === edit.id) return true
      // Between levels the next double-tap must start a new run of clicks.
      if (performance.now() < edit.nextTapAt) return false
    }
    return state.selectedIds.size !== selected.length || selected.some((id) => !state.selectedIds.has(id))
  }, { selected, edit }, changeTimeout).catch(reportTimeout)
}
