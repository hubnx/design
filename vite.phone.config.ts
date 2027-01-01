import { cpSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, mergeConfig } from 'vite'
import site from './vite.config.ts'
import app from './phone.config.ts'
import { phonePage } from './src/pages/phone-pages.ts'

const phone = mergeConfig(site, defineConfig({
  define: { 'import.meta.env.PHONE': 'true' },
  build: { outDir: app.web.folder, copyPublicDir: false },
  plugins: [{
    name: 'design-phone-pages',
    // Vite would copy public/ whole, with what the site tells search engines, the pictures of pages the app doesn't have, and a count it doesn't take.
    writeBundle({ dir }) {
      const siteOnly = ['robots.txt', 'sitemap.xml', 'template-pictures', 'count', 'count.txt'].map(name => join('public', name))
      cpSync('public', dir!, { recursive: true, filter: file => !siteOnly.includes(file) })
    },
    transformIndexHtml: { order: 'post', handler: (html, { path }) => phonePage(path, html) },
  }],
}))
// mergeConfig keeps nested keys (and can share them with the site). The app has no report form, and leads to no store.
const { feedback, app: appPage, 'open-figma-file': openFigmaFile, template, ...input } = site.build!.rolldownOptions!.input as Record<string, string>
phone.build.rolldownOptions = { ...phone.build.rolldownOptions, input }
export default phone
