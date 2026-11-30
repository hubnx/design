// Runs inside `openpencil eval` (OpenPencil's Figma-compatible plugin API), from gate0/resize.ts.
// Gate 0, check 5: "resize for every platform" on auto layout. Each template is cloned at each size and
// re-flowed by three rules: (1) text, padding, gaps, corners and fixed-size shapes scale with the square root
// of the area ratio; (2) a frame whose name ends in ⇄ lays its children in a row when it is wider than tall
// (by 1.15) and in a column otherwise, its children then sharing the space equally; (3) while anything spills out of its parent, all text shrinks by 10%
// (at most 6 times). The sizes are a stand-in until hubnx Photo's platform-sizes.ts in hubnx/web-parts exists.
const SIZES = [
  ['instagram-post', 1080, 1080], ['instagram-portrait', 1080, 1350], ['story', 1080, 1920],
  ['youtube-thumbnail', 1280, 720], ['link-preview', 1200, 628], ['x-post', 1600, 900], ['pinterest-pin', 1000, 1500],
]
const walk = (node, visit) => { visit(node); if ('children' in node) for (const child of node.children) walk(child, visit) }
const fonts = new Map()
for (const template of figma.currentPage.children) walk(template, (node) => { if (node.type === 'TEXT') fonts.set(JSON.stringify(node.fontName), node.fontName) })
for (const font of fonts.values()) await figma.loadFontAsync(font)

function spills(root) {
  const problems = []
  walk(root, (node) => {
    if (node === root || !node.parent || !node.absoluteBoundingBox || !node.parent.absoluteBoundingBox) return
    const box = node.absoluteBoundingBox, outer = node.parent.absoluteBoundingBox
    const over = Math.max(outer.x - box.x, outer.y - box.y, box.x + box.width - outer.x - outer.width, box.y + box.height - outer.y - outer.height)
    if (over > 1) problems.push(`${node.name} spills ${Math.round(over)}px`)
  })
  return problems
}

function reflow(root, fromW, fromH, toW, toH) {
  const k = Math.sqrt((toW * toH) / (fromW * fromH))
  root.resize(toW, toH)
  walk(root, (node) => {
    if (node.type === 'TEXT') node.fontSize = Math.max(8, Math.round(node.fontSize * k))
    if (node.layoutMode && node.layoutMode !== 'NONE') {
      for (const side of ['paddingLeft', 'paddingRight', 'paddingTop', 'paddingBottom']) node[side] = Math.round(node[side] * k)
      node.itemSpacing = Math.round(node.itemSpacing * k)
    }
    if (typeof node.cornerRadius === 'number' && node.cornerRadius > 0 && node.cornerRadius < 900) node.cornerRadius = Math.round(node.cornerRadius * k)
    if (node !== root && node.layoutSizingHorizontal === 'FIXED' && node.layoutSizingVertical === 'FIXED') node.resize(Math.round(node.width * k), Math.round(node.height * k))
  })
  walk(root, (node) => {
    if (!node.name.endsWith('⇄')) return
    const direction = node.width > node.height * 1.15 ? 'HORIZONTAL' : 'VERTICAL'
    if (direction === node.layoutMode) return
    // A child's Hug or Fill belongs to an axis, so after a flip the old sizes no longer make sense
    // (a hugging row squeezed the headline to nothing): flipped children share the space equally.
    node.layoutMode = direction
    node.counterAxisAlignItems = 'CENTER'
    for (const child of node.children) {
      if (child.layoutSizingHorizontal === 'FIXED' && child.layoutSizingVertical === 'FIXED') continue
      child.layoutSizingHorizontal = 'FILL'
      child.layoutSizingVertical = 'FILL'
    }
  })
  let shrinks = 0
  while (spills(root).length && shrinks < 6) {
    walk(root, (node) => { if (node.type === 'TEXT') node.fontSize = Math.max(8, Math.round(node.fontSize * 0.9)) })
    shrinks++
  }
  return { k: Math.round(k * 100) / 100, shrinks, spills: spills(root) }
}

const report = []
const sheets = {}
const templates = [...figma.currentPage.children]
let y = 3000
for (const template of templates) {
  const row = figma.createFrame()
  row.name = `${template.name} · every size`
  row.layoutMode = 'HORIZONTAL'
  row.itemSpacing = 120
  row.paddingLeft = row.paddingRight = row.paddingTop = row.paddingBottom = 80
  row.counterAxisAlignItems = 'MIN'
  row.primaryAxisSizingMode = 'AUTO'
  row.counterAxisSizingMode = 'AUTO'
  row.fills = [{ type: 'SOLID', color: { r: 0.9, g: 0.9, b: 0.92 } }]
  row.y = y
  for (const [sizeId, width, height] of SIZES) {
    const copy = template.clone()
    copy.name = `${sizeId} · ${template.name}`
    row.appendChild(copy)
    const started = Date.now()
    const outcome = reflow(copy, template.width, template.height, width, height)
    report.push({ template: template.name, size: sizeId, width, height, ms: Date.now() - started, ...outcome })
  }
  sheets[template.name] = figma.base64Encode(await row.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: 0.2 } }))
  y += 2400
}
return { report, sheets }
