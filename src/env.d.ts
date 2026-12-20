/// <reference types="vite/client" />
declare module "*.jsx?raw" { const text: string; export default text }
declare module "*.vue" { import type { DefineComponent } from "vue"; const component: DefineComponent; export default component }
declare module 'virtual:template-meta' {
  const metadata: Record<string, ReturnType<typeof import('./templates/parse-meta.ts').parseTemplateMeta>>
  export default metadata
}
interface FileSystemWritableFileStreamLike {
  write(data: Uint8Array): Promise<void>
  close(): Promise<void>
  abort?(): Promise<void>
}
interface Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string
    types?: Array<{ description?: string; accept: Record<string, string[]> }>
  }) => Promise<{ createWritable(): Promise<FileSystemWritableFileStreamLike> }>
}
