declare module "*.jsx?raw" { const text: string; export default text }
declare module "*.vue" { import type { DefineComponent } from "vue"; const component: DefineComponent; export default component }
