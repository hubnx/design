import metadata from 'virtual:template-meta'
import type { TemplateTree } from '../engine/index.ts'
import type { Job } from '../jobs.ts'
import { templatePath } from './paths.ts'

export { thumbnailUrl } from './paths.ts'

// Each template as a tree, built from its JSX at build time (vite.config.ts › templateTrees; template-tree.ts says why).
const trees = import.meta.glob<TemplateTree>('/templates/**/*.jsx', { query: '?tree', import: 'default' })
const catalogue = Object.entries(trees).map(([path, loadTree]) => ({
  ...templatePath(path.slice('/templates/'.length)), ...metadata[path], loadTree,
}))

export const listTemplates = (job?: Job['slug']) => catalogue.filter((template) => !job || template.job === job)
export const getTemplate = (id: string) => catalogue.find((template) => template.id === id)
