import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { runInNewContext } from 'node:vm'
import { createServer } from 'vite'
import { expect, test, vi } from 'vitest'
import config from '../../vite.config.ts'
import { appearanceBrowser } from '../../tests/helpers/appearance.ts'
import { applyAppearancePrefs, loadAppearancePrefs, saveAppearancePrefs } from './appearance.ts'

const defaults = { theme: 'system', contrast: 'system', uiSize: 'standard' } as const
const chosen = { theme: 'dark', contrast: 'more', uiSize: 'largest' } as const
const chosenAttributes = { 'data-theme': 'dark', 'data-contrast': 'more', 'data-ui-size': 'largest' }

test('appearance round-trips under its own key and System removes both overrides', async () => {
  const { storage, saved, root } = appearanceBrowser()
  expect(loadAppearancePrefs(storage)).toEqual(defaults)
  expect(await saveAppearancePrefs(chosen, storage)).toBe(true)
  expect(saved()).toEqual(chosen)
  expect(loadAppearancePrefs(storage)).toEqual(chosen)
  applyAppearancePrefs(chosen)
  expect(root()).toEqual(chosenAttributes)
  applyAppearancePrefs(defaults, document.documentElement)
  expect(root()).toEqual({ 'data-ui-size': 'standard' })
})

test('invalid JSON, invalid choices and blocked browser storage leave the defaults usable', async () => {
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    for (const raw of ['{', '{}', JSON.stringify({ ...chosen, theme: 'blue' }),
      JSON.stringify({ ...chosen, uiSize: 'small' }), JSON.stringify({ ...chosen, contrast: 'off' })]) {
      expect(loadAppearancePrefs({ getItem: () => raw })).toEqual(defaults)
    }
    const blocked = () => { throw new DOMException('Blocked', 'SecurityError') }
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked })
    expect(loadAppearancePrefs()).toEqual(defaults)
    await expect(saveAppearancePrefs(chosen)).resolves.toBeUndefined()
    expect(warning).toHaveBeenCalledWith('design.appearance.read_failed')
    expect(warning).toHaveBeenCalledWith('design.appearance.write_failed')
  } finally {
    warning.mockRestore()
    vi.unstubAllGlobals()
  }
})

test('a change queued behind another tab saves against the settings that tab just wrote', async () => {
  const { storage, saved } = appearanceBrowser()
  const key = 'hubnx-design:appearance'
  const { pending } = await navigator.locks.request(key, async () => {
    const pending = saveAppearancePrefs({ uiSize: 'largest' }, storage).then(success => ({ success, stored: saved() }))
    expect((await navigator.locks.query()).pending).toContainEqual(expect.objectContaining({ name: key }))
    expect(saved()).toBeNull()
    storage.setItem(key, JSON.stringify({ ...defaults, theme: 'dark' }))
    return { pending }
  })
  expect(await pending).toEqual({ success: true, stored: { ...defaults, theme: 'dark', uiSize: 'largest' } })
  expect(saved()).toEqual({ ...defaults, theme: 'dark', uiSize: 'largest' })
})

test('every entry loads appearance from this site before body and only plain pages load the footer control', async () => {
  const vite = await createServer({
    configFile: false, plugins: config.plugins,
    server: { middlewareMode: true, watch: null, hmr: false, preTransformRequests: false },
    optimizeDeps: { noDiscovery: true },
  })
  try {
    const { storage, attributes, root, documentElement } = appearanceBrowser()
    await saveAppearancePrefs(chosen, storage)
    const entries = config.build!.rolldownOptions!.input as Record<string, string>
    for (const [name, file] of Object.entries(entries)) {
      const html = await vite.transformIndexHtml('/' + relative('.', file), readFileSync(file, 'utf8'))
      const src = html.match(/<head>.*?<script src="(\/assets\/appearance-[^"]+\.js)"><\/script>.*?<\/head>/s)?.[1]
      expect(src, name).toBeDefined()
      const script = (await vite.transformRequest(src!))?.code
      expect(script, name).toContain('hubnx-design:appearance')
      attributes.clear()
      const window = { localStorage: storage, document: { documentElement } }
      runInNewContext(script!, window)
      expect(root(), name).toEqual(chosenAttributes)
      expect(/<footer>.*<\/nav>\s*<button[^>]+data-appearance-open[^>]*>Appearance<\/button>\s*<\/footer>/s.test(html), name)
        .toBe(name !== 'editor')
      expect(html.includes('/src/pages/appearance-control.ts'), name).toBe(name !== 'editor')
    }
  } finally {
    await vite.close()
  }
})
