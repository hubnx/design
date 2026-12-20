/// <reference types="vitest/config" />
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import { openPencil } from '@open-pencil/core/node/vite'
import { licensesPage } from '@hubnx/web-parts/licenses'

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url))
// The fonts in public/fonts/ are served as files, outside the bundle the licenses plugin reads, so each family's
// OFL notice is listed by hand (src/engine/font-catalogue.ts names the commit they came from).
const fontNotices = () => {
  const folder = page('./public/fonts/')
  return readdirSync(folder).filter((name) => !name.includes('.')).map((family) => ({
    name: `Font: ${family}`,
    license: 'OFL-1.1',
    source: `https://github.com/google/fonts/tree/5026800714d07231937d92eb4cceabf06e05d74e/ofl/${family}`,
    text: readFileSync(`${folder}${family}/OFL.txt`, 'utf8'),
  }))
}
const noticesAtSource = () => {
  const folder = page('./licenses/at-source/')
  const files = readdirSync(folder).filter((name) => name.endsWith('.txt'))
  return Object.fromEntries(files.map((name) => [name.slice(0, -4).replace('__', '/'), readFileSync(folder + name, 'utf8')]))
}

export default defineConfig({
  plugins: [
    vue(),
    // inject: false, because main.ts imports the engine's runtime-assets module itself, first.
    openPencil({ inject: false }),
    licensesPage({
      siteUrl: 'https://design.hubnx.com',
      // Notices for shipped packages that carry none: licenses/at-source/README.md says where each came from.
      atSource: noticesAtSource(),
      extras: fontNotices(),
      decisions: {
        // Offered as EPL-2.0 OR GPL-3.0-or-later. hubnx Design is AGPL-3.0, and takes elkjs under
        // GPL-3.0-or-later, which GPL-3.0 section 13 lets combine with AGPL-3.0 code.
        // Its package.json writes the licence as "MIT License" rather than the SPDX id; the LICENSE file it ships is MIT.
        '@figma/plugin-typings': 'MIT: its package.json spells it "MIT License"; the LICENSE file it ships is the MIT text.',
        elkjs: 'Taken under GPL-3.0-or-later, which combines with hubnx Design’s AGPL-3.0 (GPL-3.0 §13).',
      },
    }),
  ],
  build: {
    target: 'es2023',
    chunkSizeWarningLimit: 3000,
    rolldownOptions: { input: { editor: page('./index.html'), licenses: page('./licenses/index.html') } },
  },
  // A test worker whose vitest died ends itself (tests/helpers/orphan-watchdog.ts): first, always.
  test: { setupFiles: ['./tests/helpers/orphan-watchdog.ts'] },
})
