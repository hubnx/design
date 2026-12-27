import { expect, onTestFinished, test, vi } from 'vitest'
import { takePagePicture } from '../../node_modules/@hubnx/web-parts/page-picture.ts'
import { Node, parsePage, XMLSerializer } from '../../tests/helpers/site-pages.ts'

test.each(['footer', 'editor'])('the %s popup captures the page without the feedback draft', async where => {
  const artwork = where === 'footer' ? '<img src="/poster.png" loading="lazy"/>' : '<canvas class="layer-thumb"></canvas>'
  const page = parsePage(`<html data-theme="dark"><body><main>Poster${artwork}</main>
    <span data-private="">Private</span><dialog>Draft</dialog></body></html>`)
  const body = page.getElementsByTagName('body')[0]!
  const images = page.getElementsByTagName('img')
  const dialog = page.getElementsByTagName('dialog')[0]!
  const redraw = vi.fn()
  const read = vi.fn(() => 'data:image/png;base64,canvas')
  if (where === 'editor') Object.assign(page.getElementsByTagName('canvas')[0]!, { dispatchEvent: redraw, toDataURL: read })
  else Object.assign(images[0]!, {
    src: '/poster.png', complete: true, naturalWidth: 100, naturalHeight: 80,
    getBoundingClientRect: () => ({ top: 0, bottom: 80, left: 0, right: 100 }),
  })
  // The Node DOM has no CSS or rasterizer. Inspect what the browser is asked to paint.
  const prototype = Object.getPrototypeOf(body)
  prototype.querySelectorAll = function (selector: string) {
    expect(selector).toBe('[data-private]')
    return Array.from(this.getElementsByTagName('*') as HTMLCollectionOf<Element>).filter(node => node.hasAttribute('data-private'))
  }
  Object.defineProperty(prototype, 'style', { configurable: true, get() {
    const node = this
    return { set visibility(value: string) { node.setAttribute('style', 'visibility:' + value) } }
  } })
  onTestFinished(() => {
    delete prototype.querySelectorAll
    delete prototype.style
    vi.unstubAllGlobals()
  })
  const drawImage = vi.fn()
  function output() {
    return {
      width: 0,
      getContext: () => ({ drawImage, fillRect() {} }),
      toDataURL() { return 'data:image/png;base64,' + this.width },
    }
  }
  const create = page.createElement.bind(page)
  Object.assign(page, {
    body, images, styleSheets: [{ cssRules: [{ cssText: 'main { color: red; }' }] }],
    createElement: (name: string) => name === 'canvas' ? output() : create(name),
  })
  vi.stubGlobal('document', page)
  vi.stubGlobal('Node', Node)
  vi.stubGlobal('XMLSerializer', XMLSerializer)
  vi.stubGlobal('getComputedStyle', () => ({ backgroundColor: 'white' }))
  vi.stubGlobal('Image', class { async decode() {} })
  vi.stubGlobal('innerWidth', 320)
  vi.stubGlobal('innerHeight', 640)
  vi.stubGlobal('scrollX', 0)
  vi.stubGlobal('scrollY', 0)
  expect(await takePagePicture(dialog)).toBe('data:image/png;base64,320')
  expect(drawImage).toHaveBeenLastCalledWith(expect.any(Image), 0, 0, 320, 640)
  const svg = decodeURIComponent(drawImage.mock.lastCall![0].src)
  expect(svg).toContain('<foreignObject')
  expect(svg).toContain('main { color: red; }')
  expect(svg).toContain('data-theme="dark"')
  expect(svg).toContain('visibility:hidden')
  expect(svg).toContain('Poster')
  if (where === 'editor') {
    expect(redraw).toHaveBeenCalledWith(expect.objectContaining({ type: 'beforecapture' }))
    expect(redraw).toHaveBeenCalledBefore(read)
    expect(svg).toContain('class="layer-thumb"')
    expect(svg).toContain('data:image/png;base64,canvas')
  } else {
    expect(drawImage).toHaveBeenCalledWith(images[0], 0, 0)
    expect(svg).toContain('src="data:image/png;base64,100"')
  }
  expect(dialog.textContent).toBe('Draft')
  expect(svg).not.toContain('Draft')
})
