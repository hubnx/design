// Gate 0, checks 2, 3 and 7 (plans/2026-11-20 hubnx Design.md › The engine), in a headless browser that
// never takes the screen: the first load on a throttled connection, touch editing and typing on a phone, and
// every network call the page makes (any call off our own origin fails check 7).
// Run: pnpm exec node gate0/browser-check.ts <origin> <output folder>
import { chromium, type CDPSession, type Page } from 'playwright-core'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { typeLikeAPhone } from './phone-typing.ts'
import { changeTimeout, reportTimeout, trackRequests, waitForTap } from './waits.ts'

const [origin = 'http://127.0.0.1:4172', outputFolder = '../local/design-gate0/browser'] = process.argv.slice(2)
mkdirSync(outputFolder, { recursive: true })
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--mute-audio'] })
const report: Record<string, unknown> = {}
const cleanUp = async () => { await browser.close().catch(() => {}) }
process.on('SIGINT', () => { void cleanUp().then(() => process.exit(130)) })

type Request = { url: string; type: string; bytes: number }
async function load(page: Page, client: CDPSession, network: { label: string; down: number; up: number; latency: number } | null) {
  const waitForQuiet = trackRequests(page, origin)
  const requests: Request[] = []
  const pending = new Map<string, { url: string; type: string }>()
  await client.send('Network.enable')
  await client.send('Network.setCacheDisabled', { cacheDisabled: true })
  if (network) await client.send('Network.emulateNetworkConditions', { offline: false, latency: network.latency, downloadThroughput: (network.down * 1e6) / 8, uploadThroughput: (network.up * 1e6) / 8 })
  client.on('Network.requestWillBeSent', (event) => pending.set(event.requestId, { url: event.request.url, type: event.type ?? '' }))
  client.on('Network.loadingFinished', (event) => { const known = pending.get(event.requestId); if (known) requests.push({ ...known, bytes: event.encodedDataLength }) })
  const started = Date.now()
  await page.goto(origin)
  await page.waitForFunction(() => (window as any).gate0?.loaded || (window as any).gate0?.failed, null, { timeout: 180_000 })
  const failed = await page.evaluate(() => (window as any).gate0.failed)
  const readyMs = Date.now() - started
  const offOrigin = await waitForQuiet()
  const isolated = await page.evaluate(() => (window as any).crossOriginIsolated === true)
  return { readyMs, failed, isolated, requests: [...requests], offOrigin, waitForQuiet }
}

const summarize = (requests: Request[]) => ({
  count: requests.length,
  kilobytes: Math.round(requests.reduce((sum, request) => sum + request.bytes, 0) / 1024),
  biggest: [...requests].sort((a, b) => b.bytes - a.bytes).slice(0, 8).map((request) => `${Math.round(request.bytes / 1024)} KB ${new URL(request.url).pathname}`),
})

try {
  for (const network of [null, { label: 'cable', down: 40, up: 10, latency: 20 }, { label: 'fast 4G', down: 9, up: 1.5, latency: 85 }]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    const client = await context.newCDPSession(page)
    const result = await load(page, client, network)
    report[`desktop ${network?.label ?? 'unthrottled'}`] = { readyMs: result.readyMs, failed: result.failed, isolated: result.isolated, offOrigin: result.offOrigin, ...summarize(result.requests) }
    if (!network) {
      // Check 7's hard case: a document asking for our fonts, a font we don't have, and an icon. Every request must
      // still stay on our site, and Poppins must come from /fonts/.
      const before = result.requests.length
      await page.evaluate(async () => {
        await (window as any).gate0.render(`<Frame name="Fonts and icon" flex="col" gap={12} p={24} bg="#FFFFFF" w={560} h="hug">
          <Text font="Poppins" weight={600} size={40} color="#111827">Poppins SemiBold</Text>
          <Text font="Montserrat" weight={800} size={40} color="#111827">Montserrat ExtraBold</Text>
          <Text font="Montserrat" weight={300} size={40} color="#111827">Montserrat Light</Text>
          <Text font="Whyte Inktrap" weight={700} size={40} color="#111827">A font we don't have</Text>
          <Icon name="lucide:heart" size={48} color="#E11D48" />
        </Frame>`, { x: 900, y: 0 })
        ;(window as any).gate0.editor.zoomToFit?.()
      })
      const offOrigin = await result.waitForQuiet()
      const later = await client.send('Runtime.evaluate', { expression: 'performance.getEntriesByType("resource").map((entry) => entry.name)', returnByValue: true })
      const names = (later.result.value as string[])
      report.fontsAndIcon = {
        requestsAfterLoad: names.length,
        offOrigin,
        ourFonts: names.filter((name) => name.includes('/fonts/')).map((name) => new URL(name).pathname),
        iconsFromBundle: names.filter((name) => /icons|lucide/i.test(name)).map((name) => new URL(name).pathname),
        requestsBeforeIt: before,
      }
      await page.screenshot({ path: join(outputFolder, 'desktop.png') })
    }
    await context.close()
  }

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
  const page = await phone.newPage()
  const client = await phone.newCDPSession(page)
  const loaded = await load(page, client, null)
  const state = () => page.evaluate(() => { const s = (window as any).gate0.editor.state; return { selected: [...s.selectedIds], zoom: s.zoom, panX: s.panX, panY: s.panY } })
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((point, id) => ({ ...point, id })) })
  const before = await state()
  // Tap the middle of the screen, where the flyer's picture sits after zoom to fit.
  await touch('touchStart', [{ x: 195, y: 430 }]); await touch('touchEnd', [])
  await waitForTap(page, before.selected)
  const afterTap = await state()
  // A drag inside the flyer reorders auto-layout children instead of moving them, so drag a free shape placed
  // below the flyer, outside any auto layout, and compare with the same drag by mouse (both moved it alike).
  const sticker = await page.evaluate(async () => {
    const [placed] = await (window as any).gate0.render('<Rectangle name="Sticker" w={400} h={300} bg="#2563EB" />', { x: 0, y: 1150 })
    const editor = (window as any).gate0.editor, node = editor.graph.getNode(placed.id), { zoom, panX, panY } = editor.state
    return { id: placed.id, x: node.x, y: node.y, screenX: Math.round((node.x + 200) * zoom + panX), screenY: Math.round((node.y + 150) * zoom + panY) }
  })
  await touch('touchStart', [{ x: sticker.screenX, y: sticker.screenY }])
  for (let step = 1; step <= 8; step++) { await touch('touchMove', [{ x: sticker.screenX + step * 8, y: sticker.screenY - step * 4 }]); await page.waitForTimeout(16) }
  await touch('touchEnd', [])
  await page.waitForFunction(({ id, x, y }) => {
    const node = (window as any).gate0.editor.graph.getNode(id)
    return node.x !== x || node.y !== y
  }, sticker, changeTimeout).catch(reportTimeout)
  const beforeDrag = { x: sticker.x, y: sticker.y }
  const afterDrag = await page.evaluate((id: string) => { const node = (window as any).gate0.editor.graph.getNode(id); return { x: node.x, y: node.y } }, sticker.id)
  // Pinch outwards with two fingers.
  const zoomBeforePinch = (await state()).zoom
  await touch('touchStart', [{ x: 160, y: 400 }, { x: 230, y: 460 }])
  for (let step = 1; step <= 6; step++) await touch('touchMove', [{ x: 160 - step * 12, y: 400 - step * 12 }, { x: 230 + step * 12, y: 460 + step * 12 }])
  await touch('touchEnd', [])
  await page.waitForFunction((zoom) => (window as any).gate0.editor.state.zoom !== zoom, zoomBeforePinch, changeTimeout).catch(reportTimeout)
  const afterPinch = await state()
  // Touch events, not Chromium's gesture double-tap: that one arrives as mouse double-clicks, which a finger never sends.
  await page.evaluate(() => (window as any).gate0.editor.zoomToFit?.())
  const tapAt = async (x: number, y: number) => { await touch('touchStart', [{ x, y }]); await touch('touchEnd', []) }
  const typing = await typeLikeAPhone(page, async (x, y) => { await tapAt(x, y); await page.waitForTimeout(90); await tapAt(x, y) })
  await page.screenshot({ path: join(outputFolder, 'phone.png') })
  report.phone = { readyMs: loaded.readyMs, failed: loaded.failed, offOrigin: summarize(loaded.requests).offOrigin, before, afterTap, beforeDrag, afterDrag, afterPinch, typing,
    tapSelects: afterTap.selected.length > 0, dragMoves: JSON.stringify(beforeDrag) !== JSON.stringify(afterDrag), pinchZooms: afterPinch.zoom !== zoomBeforePinch }
  await phone.close()
} finally {
  writeFileSync(join(outputFolder, 'report.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
  await cleanUp()
}
