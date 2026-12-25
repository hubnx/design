const svgNamespace = 'http://www.w3.org/2000/svg'
const staticElements = new Set([
  'svg', 'g', 'defs', 'symbol', 'use', 'image', 'a', 'title', 'desc', 'view', 'switch',
  'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'textPath',
  'linearGradient', 'radialGradient', 'stop', 'pattern', 'clipPath', 'mask', 'marker',
  'filter', 'feBlend', 'feColorMatrix', 'feComponentTransfer', 'feComposite', 'feConvolveMatrix',
  'feDiffuseLighting', 'feDisplacementMap', 'feDistantLight', 'feDropShadow', 'feFlood',
  'feFuncA', 'feFuncB', 'feFuncG', 'feFuncR', 'feGaussianBlur', 'feImage', 'feMerge',
  'feMergeNode', 'feMorphology', 'feOffset', 'fePointLight', 'feSpecularLighting',
  'feSpotLight', 'feTile', 'feTurbulence',
])
const staticAttributes = new Set([
  'id', 'class', 'role', 'xml:space', 'xml:lang', 'lang', 'version', 'baseProfile', 'viewBox', 'preserveAspectRatio',
  'cursor', 'focusable', 'pointer-events', 'overflow', 'color-interpolation', 'color-rendering',
  'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points',
  'pathLength', 'transform', 'transform-origin', 'vector-effect', 'display', 'visibility', 'opacity',
  'color', 'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap',
  'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'paint-order',
  'gradientUnits', 'gradientTransform', 'spreadMethod', 'fx', 'fy', 'fr', 'stop-color', 'stop-opacity',
  'patternUnits', 'patternContentUnits', 'patternTransform', 'clip-path', 'clip-rule', 'clipPathUnits',
  'mask', 'maskUnits', 'maskContentUnits', 'mask-type', 'marker-start', 'marker-mid', 'marker-end',
  'markerWidth', 'markerHeight', 'markerUnits', 'refX', 'refY', 'orient', 'shape-rendering', 'image-rendering',
  'dx', 'dy', 'rotate', 'textLength', 'lengthAdjust', 'startOffset', 'text-anchor', 'dominant-baseline',
  'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'word-spacing', 'text-rendering',
  'filter', 'filterUnits', 'primitiveUnits', 'color-interpolation-filters', 'in', 'in2', 'result', 'type',
  'values', 'mode', 'operator', 'stdDeviation', 'flood-color', 'flood-opacity', 'baseFrequency', 'seed',
  'numOctaves', 'stitchTiles', 'scale', 'xChannelSelector', 'yChannelSelector', 'radius', 'edgeMode',
  'k1', 'k2', 'k3', 'k4', 'slope', 'intercept', 'amplitude', 'exponent', 'offset', 'tableValues',
  'order', 'kernelMatrix', 'kernelUnitLength', 'divisor', 'bias', 'targetX', 'targetY', 'preserveAlpha',
  'lighting-color', 'surfaceScale', 'diffuseConstant', 'specularConstant', 'specularExponent',
  'azimuth', 'elevation', 'z', 'pointsAtX', 'pointsAtY', 'pointsAtZ', 'limitingConeAngle',
])

// Inline HTML decodes many more character references than XML. Allow only
// the shared text escapes that cannot introduce markup or CSS functions.
const indirectContent = /&(?!(?:amp|quot|apos);)|@import|\\|\0/i
// Keep ordinary comments and the XML declaration. Other declarations and
// processing instructions can load resources or hide markup from one parser.
const unsafeMarkup = /<!(?!--)|<!---?>|<\?(?!xml\s)/
// Only ASCII whitespace can precede a local fragment. Keep quoted and unquoted
// values disjoint so a long run of spaces can only be consumed one way.
const externalPaint = /\bimage-set\s*\(|\burl\s*\([ \t\r\n\f]*(?:["'][ \t\r\n\f]*[^# \t\r\n\f]|[^# \t\r\n\f"'])/i

function staticAttribute({ name, value }: Attr) {
  if (name === 'xmlns') return value === svgNamespace
  if (name === 'xmlns:xlink') return value === 'http://www.w3.org/1999/xlink'
  if (name === 'href' || name === 'xlink:href') return /^[ \t\r\n\f]*#/.test(value)
  return (staticAttributes.has(name) || name.startsWith('aria-')) && !externalPaint.test(value)
}

function xmlParser(): DOMParser {
  if (typeof DOMParser !== 'undefined') return new DOMParser()
  // Node has no DOMParser. Use the XML parser already shipped with the engine.
  const { createRequire } = process.getBuiltinModule('node:module')
  const engine = createRequire(createRequire(import.meta.url).resolve('@open-pencil/core'))
  const xml = engine('@xmldom/xmldom')
  return new xml.DOMParser({
    onError: xml.onWarningStopParsing,
    // Keep Unicode separators distinct from ASCII whitespace in references.
    normalizeLineEndings: (text: string) => text.replace(/\r\n?/g, '\n'),
  })
}

const parser = xmlParser()

function staticDrawing(svg: string) {
  if (unsafeMarkup.test(svg) || indirectContent.test(svg)) return false
  let document: Document
  try {
    document = parser.parseFromString(svg, 'application/xml')
  } catch {
    return false
  }
  if (document.documentElement.tagName !== 'svg') return false
  for (const element of document.getElementsByTagName('*')) {
    // Bare <svg> gets its namespace from inline HTML. Any explicit binding
    // must still be SVG, including on descendants of the root.
    if (element.namespaceURI !== null && element.namespaceURI !== svgNamespace) return false
    if (!staticElements.has(element.tagName)) return false
    // HTML parses children of these SVG elements as HTML.
    if (element.parentNode?.nodeName === 'title' || element.parentNode?.nodeName === 'desc') return false
    for (const attribute of element.attributes) {
      if (!staticAttribute(attribute)) return false
    }
  }
  return true
}

export function inertSvg(contents: string | Uint8Array) {
  let svg: string
  if (typeof contents === 'string') svg = contents
  else {
    let encoding = 'utf-8'
    if (contents[0] === 0xff && contents[1] === 0xfe) encoding = 'utf-16le'
    if (contents[0] === 0xfe && contents[1] === 0xff) encoding = 'utf-16be'
    try {
      svg = new TextDecoder(encoding, { fatal: true }).decode(contents)
    } catch {
      return false
    }
  }
  return staticDrawing(svg)
}
