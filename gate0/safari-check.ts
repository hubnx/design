// Gate 0 in Safari's engine: Playwright's WebKit build, headless, never taking the screen. It measures the first
// load, whether the page is cross-origin isolated (Photo's picture models need it), any call off our site, and on
// an iPhone-sized screen a tap and typing. Playwright drives WebKit with one finger only, so drag and pinch stay
// with the Chromium check; a real iPhone's keyboard is left to users (docs/gate0.md › Typing on a phone).
// Run: pnpm exec node gate0/safari-check.ts <origin> <output folder>
import { webkit, devices, type Page } from 'playwright-core'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { typeLikeAPhone } from './phone-typing.ts'

const [origin = 'http://127.0.0.1:4172', outputFolder = '../local/design-gate0/safari'] = process.argv.slice(2)
mkdirSync(outputFolder, { recursive: true })
const browser = await webkit.launch({ headless: true })
const report: Record<string, unknown> = { browserVersion: browser.version() }
const cleanUp = async () => { await browser.close().catch(() => {}) }
process.on('SIGINT', () => { void cleanUp().then(() => process.exit(130)) })

async function load(page: Page) {
  const requests: { url: string; bytes: number }[] = []
  const errors: string[] = []
  page.on('requestfinished', async (request) => {
    const sizes = await request.sizes().catch(() => null)
    requests.push({ url: request.url(), bytes: sizes ? sizes.responseBodySize + sizes.responseHeadersSize : 0 })
  })
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('pageerror', (error) => errors.push(String(error)))
  const started = Date.now()
  await page.goto(origin)
  await page.waitForFunction(() => (window as any).gate0?.loaded || (window as any).gate0?.failed, null, { timeout: 180_000 })
  const readyMs = Date.now() - started
  await page.waitForTimeout(1500)
  const facts = await page.evaluate(() => ({
    failed: (window as any).gate0.failed,
    isolated: (window as any).crossOriginIsolated === true,
    sharedMemory: typeof SharedArrayBuffer === 'function',
    webgl2: Boolean(document.createElement('canvas').getContext('webgl2')),
  }))
  return {
    readyMs, ...facts, errors,
    requests: requests.length,
    kilobytes: Math.round(requests.reduce((sum, request) => sum + request.bytes, 0) / 1024),
    offOrigin: requests.map((request) => request.url).filter((url) => !url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:')),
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
  await page.touchscreen.tap(196, 330)
  await page.waitForTimeout(300)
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
