// Gate 0 in Safari's engine: Playwright's WebKit build, headless, never taking the screen. It measures the first
// load, whether the page is cross-origin isolated (Photo's picture models need it), any call off our site, and on
// an iPhone-sized screen a tap and typing. Playwright drives WebKit with one finger only, so drag and pinch stay
// with the Chromium check; a real iPhone's keyboard is left to users (docs/gate0.md › Typing on a phone).
// Run: pnpm exec node gate0/safari-check.ts <origin> <output folder>
import { webkit, devices, type Page } from 'playwright-core'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { typeLikeAPhone } from './phone-typing.ts'
import { trackRequests, waitForTap } from './waits.ts'

const [origin = 'http://127.0.0.1:4172', outputFolder = '../local/design-gate0/safari'] = process.argv.slice(2)
mkdirSync(outputFolder, { recursive: true })
const browser = await webkit.launch({ headless: true })
const report: Record<string, unknown> = { browserVersion: browser.version() }
const cleanUp = async () => { await browser.close().catch(() => {}) }
process.on('SIGINT', () => { void cleanUp().then(() => process.exit(130)) })

async function load(page: Page) {
  const waitForQuiet = trackRequests(page, origin)
  const requestSizes: number[] = []
  const errors: string[] = []
  page.on('requestfinished', async (request) => {
    const sizes = await request.sizes().catch(() => null)
    requestSizes.push(sizes ? sizes.responseBodySize + sizes.responseHeadersSize : 0)
  })
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('pageerror', (error) => errors.push(String(error)))
  const started = Date.now()
  await page.goto(origin)
  await page.waitForFunction(() => (window as any).gate0?.loaded || (window as any).gate0?.failed, null, { timeout: 180_000 })
  const readyMs = Date.now() - started
  const offOrigin = await waitForQuiet()
  const facts = await page.evaluate(() => ({
    failed: (window as any).gate0.failed,
    isolated: (window as any).crossOriginIsolated === true,
    sharedMemory: typeof SharedArrayBuffer === 'function',
    webgl2: Boolean(document.createElement('canvas').getContext('webgl2')),
  }))
  return {
    readyMs, ...facts, errors,
    requests: requestSizes.length,
    kilobytes: Math.round(requestSizes.reduce((sum, bytes) => sum + bytes, 0) / 1024),
    offOrigin,
  }
}

try {
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const desktopPage = await desktop.newPage()
  report.desktop = await load(desktopPage)
  await desktopPage.screenshot({ path: join(outputFolder, 'desktop.png') })
  await desktop.close()

  const phone = await browser.newContext({ ...devices['iPhone 15'] })
  const page = await phone.newPage()
  const loaded = await load(page)
  const selectedBeforeTap = await page.evaluate(() => [...(window as any).gate0.editor.state.selectedIds])
  await page.touchscreen.tap(196, 330)
  await waitForTap(page, selectedBeforeTap)
  const selectedAfterTap = await page.evaluate(() => [...(window as any).gate0.editor.state.selectedIds])
  const typing = await typeLikeAPhone(page, async (x, y) => { await page.touchscreen.tap(x, y); await page.waitForTimeout(90); await page.touchscreen.tap(x, y) })
  await page.screenshot({ path: join(outputFolder, 'phone.png') })
  report.phone = { ...loaded, selectedAfterTap, tapSelects: selectedAfterTap.length > 0, typing }
  await phone.close()
} finally {
  writeFileSync(join(outputFolder, 'report.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
  await cleanUp()
}
