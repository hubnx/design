// The shared page-picture module chooses the viewport, scale and omissions. The browser
// can paint HTML in an SVG image, provided the image carries its own styles and pictures.
interface PictureOptions {
  width: number
  height: number
  scale: number
  backgroundColor: string
  style: Partial<CSSStyleDeclaration>
  filter: (node: Node) => boolean
  onCloneNode: (copy: Node) => void
  fetchFn: (url: string) => Promise<string | false>
}

async function inlineImage(image: HTMLImageElement, copy: HTMLImageElement, options: PictureOptions) {
  const url = image.currentSrc || image.src
  const substitute = await options.fetchFn(url)
  if (substitute || url.startsWith('data:')) {
    copy.setAttribute('src', substitute || url)
  } else if (image.complete && image.naturalWidth) {
    const pixels = document.createElement('canvas')
    pixels.width = image.naturalWidth
    pixels.height = image.naturalHeight
    pixels.getContext('2d')!.drawImage(image, 0, 0)
    copy.setAttribute('src', pixels.toDataURL())
  }
}

async function copyBody(body: HTMLElement, options: PictureOptions) {
  const images: Promise<void>[] = []
  function copyElement(source: Element): Element {
    if (source.localName === 'canvas' || source.localName === 'img') {
      // Cloning an image with its URL can start a download even for an offscreen thumbnail.
      const picture = document.createElement('img')
      for (const { name, value } of source.attributes) {
        if (!['src', 'srcset', 'loading'].includes(name)) picture.setAttribute(name, value)
      }
      if (source.localName === 'canvas') {
        // WebGL can discard the buffer after each frame. Redraw only for this read.
        source.dispatchEvent(new Event('beforecapture'))
        picture.setAttribute('src', (source as HTMLCanvasElement).toDataURL())
      } else {
        images.push(inlineImage(source as HTMLImageElement, picture, options))
      }
      return picture
    }
    const copy = source.cloneNode(false) as Element
    for (const child of source.childNodes) {
      if (!options.filter(child) || child.nodeName === 'SCRIPT') continue
      if (child.nodeType === Node.ELEMENT_NODE) copy.appendChild(copyElement(child as Element))
      if (child.nodeType === Node.TEXT_NODE) copy.appendChild(child.cloneNode())
    }
    return copy
  }
  const copy = copyElement(body) as HTMLElement
  Object.assign(copy.style, options.style)
  options.onCloneNode(copy)
  await Promise.all(images)
  return copy
}

export async function domToPng(body: HTMLElement, options: PictureOptions) {
  const { width, height, scale, backgroundColor } = options
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const frame = document.createElementNS(svg.namespaceURI, 'foreignObject')
  for (const element of [svg, frame]) {
    element.setAttribute('width', String(width))
    element.setAttribute('height', String(height))
  }
  // Appearance preferences and the site's CSS variables belong to :root in the picture too.
  for (const attribute of document.documentElement.attributes) {
    if (attribute.name.startsWith('data-')) svg.setAttribute(attribute.name, attribute.value)
  }
  const style = document.createElementNS(svg.namespaceURI, 'style')
  style.textContent = Array.from(document.styleSheets, sheet =>
    Array.from(sheet.cssRules, rule => rule.cssText).join('\n')).join('\n')
  svg.appendChild(style)
  svg.appendChild(frame)
  frame.appendChild(await copyBody(body, options))

  const image = new Image()
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg))
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const context = canvas.getContext('2d')!
  context.fillStyle = backgroundColor
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL()
}
