import { createStreamingJSXParser } from '@open-pencil/design-jsx'

export { imageSize } from '@open-pencil/scene-graph/images'

// OpenPencil's preview reads literal props without executing the template in Vite.
export function templateFrame(source: string) {
  const { tree } = createStreamingJSXParser().append(source)
  if (tree?.type !== 'frame') throw new Error('Expected a root <Frame>')
  return tree.props
}

export function templateName(name: string) {
  return name.replace(/[⇄?\s]+$/u, '')
}
