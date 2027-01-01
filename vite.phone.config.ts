import { unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, mergeConfig } from 'vite'
import site from './vite.config.ts'
import app from './phone.config.ts'
import { phonePage } from './src/pages/phone-pages.ts'

const phone = mergeConfig(site, defineConfig({
  define: { 'import.meta.env.PHONE': 'true' },
  build: { outDir: app.web.folder },
  plugins: [{
    name: 'design-phone-pages',
    transformIndexHtml: { order: 'post', handler: (html, { path }) => phonePage(path, html) },
    // Vite also copies public/ wholesale, including the addresses of pages the app doesn't have.
    writeBundle({ dir }) { unlinkSync(join(dir!, 'sitemap.xml')) },
  }],
}))
// mergeConfig keeps nested keys (and can share them with the site). The app has no report form, and leads to no store.
const { feedback, app: appPage, 'open-figma-file': openFigmaFile, ...input } = site.build!.rolldownOptions!.input as Record<string, string>
phone.build.rolldownOptions = { ...phone.build.rolldownOptions, input }
export default phone
