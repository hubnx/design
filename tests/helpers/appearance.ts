import { compileStyle, compileTemplate } from 'vue/compiler-sfc'
import { onTestFinished, vi } from 'vitest'

export function appearanceBrowser() {
  const attributes = new Map<string, string>()
  const documentElement = {
    getAttribute: (name: string) => attributes.get(name) ?? null,
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    removeAttribute: (name: string) => attributes.delete(name),
  }
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  }
  vi.stubGlobal('document', { documentElement })
  vi.stubGlobal('localStorage', storage)
  onTestFinished(() => { vi.unstubAllGlobals() })
  return {
    storage, attributes, documentElement,
    saved: () => JSON.parse(storage.getItem('hubnx-design:appearance') ?? 'null'),
    root: () => Object.fromEntries(attributes),
  }
}

export function appearanceInputs(source: string) {
  const inputs = new Map<string, Record<string, string>>()
  compileTemplate({ source, filename: 'appearance-control.html', id: 'appearance', compilerOptions: {
    nodeTransforms: [node => {
      if (!('tag' in node) || node.tag !== 'label') return
      const [input, label] = node.children
      if (!input || !('tag' in input) || input.tag !== 'input' || !label) return
      const props = Object.fromEntries(input.props.map(prop => [prop.name, 'value' in prop ? prop.value?.content ?? '' : '']))
      inputs.set(label.loc.source, props)
    }],
  } })
  return inputs
}

export function checkboxStyles(css: string) {
  const { rawResult } = compileStyle({ source: css, filename: 'appearance-control.css', id: 'appearance' })
  return function checkbox(state: string) {
    const styles: Record<string, string> = {}
    rawResult!.root.walkRules('.appearance-panel input[type=checkbox]' + state, rule => {
      rule.walkDecls(({ prop, value }) => { styles[prop] = value })
    })
    return styles
  }
}
