import metadata from 'virtual:template-meta'
import type { Job } from '../jobs.ts'
import { templatePath } from './paths.ts'

export { thumbnailUrl } from './paths.ts'

const sources = import.meta.glob<string>('/templates/**/*.jsx', { query: '?raw', import: 'default' })
const catalogue = Object.entries(sources).map(([path, loadSource]) => ({
  ...templatePath(path.slice('/templates/'.length)), ...metadata[path], loadSource,
}))

export const listTemplates = (job?: Job['slug']) => catalogue.filter((template) => !job || template.job === job)
export const getTemplate = (id: string) => catalogue.find((template) => template.id === id)
