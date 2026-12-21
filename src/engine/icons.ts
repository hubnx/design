// Icons come from a set bundled with the app (Lucide, ISC), never from Iconify's servers. The set loads only when
// someone opens the icon picker or places an icon, so it adds nothing to the first load.
import { createIconifyProvider, type IconProvider } from '@open-pencil/core/icons'

type IconifyJson = {
  prefix: string; icons: Record<string, { hidden?: boolean }>; aliases?: Record<string, { parent: string }>
  width?: number; height?: number; info?: { name?: string; total?: number; license?: { title?: string } }
}
let lucide: Promise<IconifyJson> | undefined
const loadLucide = () => (lucide ??= import('@iconify-json/lucide/icons.json', { with: { type: 'json' } }).then((module) => (module.default ?? module) as IconifyJson))

let index: Promise<Array<{ name: string; terms: string }>> | undefined
const loadIndex = () => (index ??= loadLucide().then((set) => {
  const byParent = new Map<string, string[]>()
  for (const [alias, { parent }] of Object.entries(set.aliases ?? {})) byParent.set(parent, [...(byParent.get(parent) ?? []), alias])
  return Object.entries(set.icons).filter(([, icon]) => !icon.hidden).map(([name]) => ({ name, terms: [name, ...(byParent.get(name) ?? [])].join(' ') }))
}))

export const bundledIcons: IconProvider = createIconifyProvider({
  async fetchCollection(prefix, iconNames) {
    if (prefix !== 'lucide') return { prefix, icons: {} } as never
    const set = await loadLucide()
    const icons = Object.fromEntries(iconNames.filter((name) => name in set.icons).map((name) => [name, set.icons[name]]))
    return { prefix, icons, width: set.width, height: set.height } as never
  },
  async collections() {
    const set = await loadLucide()
    return [{ prefix: 'lucide', name: set.info?.name ?? 'Lucide', total: Object.keys(set.icons).length, category: null, license: set.info?.license?.title ?? 'ISC', multicolor: false }]
  },
  async collectionIcons(prefix) {
    return prefix === 'lucide' ? (await loadIndex()).map(({ name }) => `lucide:${name}`) : []
  },
  async search(query, options) {
    if (options?.prefix && options.prefix !== 'lucide') return { icons: [], total: 0, collections: {} as Record<string, { name: string; total: number }> }
    const [set, entries] = await Promise.all([loadLucide(), loadIndex()])
    const words = query.toLowerCase().split(/[\s-]+/).filter(Boolean)
    const joined = words.join('-')
    const score = (name: string) => name === joined ? 0 : name.startsWith(joined) ? 1 : words.every((word) => name.includes(word)) ? 2 : 3
    const matches = words.length
      ? entries.filter(({ terms }) => words.every((word) => terms.includes(word)))
        .sort((a, b) => score(a.name) - score(b.name) || a.name.localeCompare(b.name))
      : entries
    const icons = matches.slice(0, options?.limit ?? 64).map(({ name }) => `lucide:${name}`)
    return { icons, total: matches.length, collections: { lucide: { name: set.info?.name ?? 'Lucide', total: Object.keys(set.icons).length } } }
  },
})
