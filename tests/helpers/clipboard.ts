/** What the system's clipboard holds, as a browser passes it from page to page. */
export function clipboard(files: File[] = [], held: Record<string, string> = {}) {
  return { files, types: files.length ? ['Files'] : [], held, dropEffect: 'none',
    setData(type: string, value: string) { held[type] = value }, getData: (type: string) => held[type] ?? '' }
}
export type Clipboard = ReturnType<typeof clipboard>
