/// <reference types="vite/client" />
declare module "*.jsx?raw" { const text: string; export default text }
declare module "*.vue" { import type { DefineComponent } from "vue"; const component: DefineComponent; export default component }
declare module 'virtual:template-meta' {
  const metadata: Record<string, ReturnType<typeof import('./templates/parse-meta.ts').parseTemplateMeta>>
  export default metadata
}
