// Icons come from a set bundled with the app (Lucide, ISC), never from Iconify's servers. The set loads only when
// someone opens the icon picker or places an icon, so it adds nothing to the first load.
import { createIconifyProvider, type IconProvider } from '@open-pencil/core/icons'

export type IconifyJson = { prefix: string; icons: Record<string, unknown>; aliases?: Record<string, { parent: string }>; width?: number; height?: number; info?: { name?: string; total?: number; license?: { title?: string } } }
// Plain Node, which draws the thumbnails, wants to be told that this is JSON. A build must not be: it leaves an import()
// that says so as it is written here, and no browser finds a package by its name.
const lucideSet = () => import.meta.env
  ? import('@iconify-json/lucide/icons.json')
  : import('@iconify-json/lucide/icons.json', { with: { type: 'json' } })
let lucide: Promise<IconifyJson> | undefined
let loadedLucide: IconifyJson | undefined
export const loadLucide = () =>
  (lucide ??= lucideSet()
    .then((module) => (loadedLucide = (module.default ?? module) as IconifyJson))
    .catch((error) => { lucide = undefined; throw error }))

export const hasLucideIcon = (set: IconifyJson, name: string): boolean => Object.hasOwn(set.icons, name)

export const hasLoadedLucideIcon = (id: string): boolean | null =>
  !id.startsWith('lucide:') ? false : loadedLucide ? hasLucideIcon(loadedLucide, id.slice(7)) : null

export const bundledIcons: IconProvider = createIconifyProvider({
  async fetchCollection(prefix, iconNames) {
    if (prefix !== 'lucide') return { prefix, icons: Object.create(null) } as never
    const set = await loadLucide()
    const icons = Object.create(null) as Record<string, unknown>
    for (const name of iconNames) if (hasLucideIcon(set, name)) icons[name] = set.icons[name]
    return { prefix, icons, width: set.width, height: set.height } as never
  },
  async collections() {
    const set = await loadLucide()
    return [{ prefix: 'lucide', name: set.info?.name ?? 'Lucide', total: Object.keys(set.icons).length, category: null, license: set.info?.license?.title ?? 'ISC', multicolor: false }]
  },
  async collectionIcons(prefix) {
    if (prefix !== 'lucide') return []
    return Object.keys((await loadLucide()).icons).map((name) => `lucide:${name}`)
  },
  async search(query, options) {
    const set = await loadLucide()
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const matches = Object.keys(set.icons).filter((name) => words.every((word) => name.includes(word)))
    const icons = matches.slice(0, options?.limit ?? 64).map((name) => `lucide:${name}`)
    return { icons, total: matches.length, collections: { lucide: { name: set.info?.name ?? 'Lucide', total: Object.keys(set.icons).length } } }
  },
})
