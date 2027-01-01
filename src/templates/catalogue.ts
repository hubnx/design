import metadata from 'virtual:template-meta'
import slots from '../../templates/pictures.json'
import type { TemplateTree } from '../engine/template-tree.ts'
import type { Job } from '../jobs.ts'
import { OPENS_WITH, UNLISTED } from './gallery.ts'
import { templatePath } from './paths.ts'

export { thumbnailUrl } from './paths.ts'

// Each template as a tree, built from its JSX at build time (vite.config.ts › templateTrees; template-tree.ts says why).
const trees = import.meta.glob<TemplateTree>('/templates/**/*.jsx', { query: '?tree', import: 'default' })
const pictures: Record<string, Record<string, string>> = slots
const catalogue = Object.entries(trees).flatMap(([path, loadTree]) => {
  // A file the build left out may stand in a folder that is no job's.
  const meta = metadata[path]
  if (!meta) return []
  const place = templatePath(path.slice('/templates/'.length))
  return [{ ...place, ...meta, pictures: pictures[place.id], loadTree }]
})

export const getTemplate = (id: string) => catalogue.find((template) => template.id === id)

const opening = Object.entries(OPENS_WITH).flatMap(([job, slugs]) => slugs.map((slug) => `${job}/${slug}`))
const listed = [
  ...opening.flatMap((id) => {
    const template = getTemplate(id)
    return template ? [template] : []
  }),
  ...catalogue.filter(({ id }) => !opening.includes(id) && !UNLISTED.includes(id)),
]

export const listTemplates = (job?: Job['slug']) => listed.filter((template) => !job || template.job === job)
