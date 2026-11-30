// Runs inside `openpencil eval` (OpenPencil's Figma-compatible plugin API), from gate0/resize.ts.
// Gate 0, check 5: "resize for every platform" on auto layout. Each template is cloned at each size and
// re-flowed by these rules:
// 1. Text, padding, gaps, corners and fixed-size shapes scale with the square root of the ratio of the size's
//    safe area to the template's area.
// 2. A frame whose name ends in ⇄ lays its children in a row when it's wider than tall (by 1.15) and in a column
//    otherwise, its children then sharing the space equally.
// 3. While anything spills out of its parent, all text shrinks by 10% (at most 6 times); if that isn't enough,
//    layers whose name ends in ? hide, the least needed (last) first, and the text grows back.
// 4. The root's padding is at least the platform's safe-area inset on each side, so nothing that matters sits
//    under a story's bars or a thumbnail's timestamp.
// SIZES is prepended by gate0/resize.ts from @hubnx/web-parts/platform-sizes: [id, width, height, safe insets].
const walk = (node, visit) => { visit(node); if ('children' in node) for (const child of node.children) walk(child, visit) }
const fonts = new Map()
for (const template of figma.currentPage.children) walk(template, (node) => { if (node.type === 'TEXT') fonts.set(JSON.stringify(node.fontName), node.fontName) })
for (const font of fonts.values()) await figma.loadFontAsync(font)

function spills(root) {
  const problems = []
  walk(root, (node) => {
    if (node === root || !node.visible || !node.parent || !node.absoluteBoundingBox || !node.parent.absoluteBoundingBox) return
    const box = node.absoluteBoundingBox, outer = node.parent.absoluteBoundingBox
    const over = Math.max(outer.x - box.x, outer.y - box.y, box.x + box.width - outer.x - outer.width, box.y + box.height - outer.y - outer.height)
    if (over > 1) problems.push(`${node.name} spills ${Math.round(over)}px`)
  })
  return problems
}

function reflow(root, fromW, fromH, toW, toH, insets) {
  // Content lives inside the safe area, so that is the room it scales to.
  const k = Math.sqrt(((toW - insets.left - insets.right) * (toH - insets.top - insets.bottom)) / (fromW * fromH))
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
  for (const side of ['Left', 'Right', 'Top', 'Bottom']) root[`padding${side}`] = Math.max(root[`padding${side}`], insets[side.toLowerCase()])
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
  const fit = () => {
    let shrinks = 0
    while (spills(root).length && shrinks < 6) {
      walk(root, (node) => { if (node.type === 'TEXT') node.fontSize = Math.max(8, Math.round(node.fontSize * 0.9)) })
      shrinks++
    }
    return shrinks
  }
  const sizesBefore = new Map()
  walk(root, (node) => { if (node.type === 'TEXT') sizesBefore.set(node.id, node.fontSize) })
  let shrinks = fit()
  const hidden = []
  // Optional layers, listed in the template's order, go from the last (the least needed) until it fits.
  const optional = []
  walk(root, (node) => { if (node.name.endsWith('?')) optional.push(node) })
  while (spills(root).length && optional.length) {
    const layer = optional.pop()
    layer.visible = false
    hidden.push(layer.name)
    walk(root, (node) => { if (sizesBefore.has(node.id)) node.fontSize = sizesBefore.get(node.id) })
    shrinks = fit()
  }
  return { k: Math.round(k * 100) / 100, shrinks, hidden, spills: spills(root) }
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
  for (const [sizeId, width, height, insets] of SIZES) {
    const copy = template.clone()
    copy.name = `${sizeId} · ${template.name}`
    row.appendChild(copy)
    const started = Date.now()
    const outcome = reflow(copy, template.width, template.height, width, height, insets)
    report.push({ template: template.name, size: sizeId, width, height, ms: Date.now() - started, ...outcome })
  }
  sheets[template.name] = figma.base64Encode(await row.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: 0.08 } }))
  y += 2400
}
return { report, sheets }
