// A template's JSX text becomes a plain tree here, in Node: at build time (vite.config.ts › templateTrees), for
// thumbnails and in tests. The browser only renders trees, because turning JSX text into one runs `new Function`, which
// the site's content policy refuses (script-src 'self' 'wasm-unsafe-eval'; infra/site.yaml in part 27).
import { buildComponent, createElement, resolveToTree, type TreeNode } from '@open-pencil/design-jsx'

export type TemplateTree = TreeNode

export function templateTree(source: string): TemplateTree {
  const tree = resolveToTree(createElement(buildComponent(source), null))
  if (!tree) throw new Error('A template must return one element (Frame, Text…)')
  return tree
}
