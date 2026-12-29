import { createRenderer, type Component } from 'vue'

type Node = {
  tag?: string
  text?: string
  children: Node[]
  [key: string]: unknown
}

export function textContent(node: Node | undefined): string {
  if (!node) return ''
  return (node.text ?? '') + node.children.map(textContent).join('')
}

export function findAll(root: Node, predicate: (node: Node) => boolean): Node[] {
  const out: Node[] = []
  if (predicate(root)) out.push(root)
  for (const child of root.children) for (const match of findAll(child, predicate)) out.push(match)
  return out
}

export function click(button: Node, detail = 0) {
  const activate = button.onClick as (event: { detail: number }) => void | Promise<void>
  return activate({ detail })
}

export function mountComponent(component: Component) {
  const root: Node = { tag: 'root', children: [] }
  let canvas: Node | undefined
  const noop = () => {}

  const renderer = createRenderer<Node, Node>({
    querySelector: selector => findAll(root, node => '#' + node.id === selector)[0] ?? null,
    createElement(tag) {
      const node: Node = {
        tag, children: [], focus: noop, scrollIntoView: noop, showModal() { node.open = true },
        close(value = '') { node.open = false; node.returnValue = value; (node.onClose as (() => void) | undefined)?.() },
        options: [], getBoundingClientRect: () => ({ left: 0, top: 0 }),
        addEventListener(type: string, fn: EventListener) { node[type] = fn }, removeEventListener: noop,
      }
      if (tag === 'canvas-root') canvas = node
      return node
    },
    patchProp(element, key, _, value) { element[key] = value },
    setElementText(element, text) { element.text = text },
    createText: (text) => ({ text, children: [] }),
    createComment: () => ({ children: [] }),
    setText(node, text) { node.text = text },
    insert(child, parent, anchor) {
      const existing = parent.children.indexOf(child)
      if (existing >= 0) parent.children.splice(existing, 1)
      const anchorIndex = anchor ? parent.children.indexOf(anchor) : -1
      if (anchorIndex >= 0) parent.children.splice(anchorIndex, 0, child)
      else parent.children.push(child)
      child.parent = parent
    },
    remove(child) {
      const parent = child?.parent as Node | undefined
      if (!parent) return
      const index = parent.children.indexOf(child)
      if (index >= 0) parent.children.splice(index, 1)
      child.parent = undefined
    },
    parentNode: (node) => (node?.parent as Node | null) ?? null,
    nextSibling(node) {
      const parent = node?.parent as Node | undefined
      if (!parent) return null
      const index = parent.children.indexOf(node)
      return index >= 0 ? (parent.children[index + 1] ?? null) : null
    },
  })

  const app = renderer.createApp(component)
  app.mount(root)
  return {
    app,
    root,
    ready: () => ((canvas?.onReady ?? canvas?.onReadyOnce) as () => void)?.(),
    error: () => textContent(findAll(root, (node) => node.role === 'alert')[0]),
  }
}
