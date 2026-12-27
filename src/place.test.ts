// Rule: every visible sentence in the editor that names the browser, Safari or a tab
// comes from src/place.ts so the phone app never talks about a browser.
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, test, vi } from 'vitest'

const PLACE_WORD = /\b(browser|safari|tab)\b/i

// The short list of non-place matches in src/ that intentionally mention browser or Tab.
const ALLOWED: Readonly<Record<string, readonly RegExp[]>> = {
  // Browser-only download fallback; never called in the phone app.
  'src/download/download.ts': [/^Couldn’t start the download\. Check your browser’s download settings and try again\.$/],
  // The keyboard Tab key, not a browser tab.
  'src/editor/EditorCanvas.vue': [/^Enter opens or edits a layer\. Tab goes to the next\. F6 goes to its settings\. Esc lets go\.$/],
  // Design mockup frame element name ("Browser window", beside "Phone" and "Photo print").
  'src/engine/elements.ts': [/^Browser window$/],
  // Build-time website SEO descriptions outside the editor.
  'src/pages/job-content.ts': [/templates you can edit in your browser/],
  'src/pages/start-content.ts': [/Make posts, thumbnails, flyers, posters, banners, invitations, logos and slides in your browser\./],
  // Internal storage errors caught and replaced before display.
  'src/pending-file.ts': [/^Browser storage isn’t available\.$/, /^Couldn’t open browser storage\.$/],
  'src/storage/browser-store.ts': [
    /^Browser storage request failed\.$/,
    /^Browser storage request was aborted\.$/,
    /^Browser storage isn’t available\.$/,
    /^Couldn’t open browser storage\.$/,
  ],
}

const SCRIPT_TOKENS = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g

function scriptSentences(code: string): string[] {
  const found: string[] = []
  for (const [token] of code.matchAll(SCRIPT_TOKENS)) {
    if (token.startsWith('//') || token.startsWith('/*')) continue
    const text = token.slice(1, -1).replace(/\s+/g, ' ').trim()
    if (text.includes(' ') && PLACE_WORD.test(text)) found.push(text)
  }
  return found
}

function templateSentences(template: string): string[] {
  const clean = template.replace(/<!--[\s\S]*?-->/g, '')
  const found: string[] = []
  for (const [, raw] of clean.matchAll(/>([^<]+)</g)) {
    const text = raw!.replace(/\{\{[\s\S]*?\}\}/g, '').replace(/\s+/g, ' ').trim()
    if (text.includes(' ') && PLACE_WORD.test(text)) found.push(text)
  }
  return found
}

function visiblePlaceSentences(file: string, source: string): string[] {
  if (!file.endsWith('.vue')) return scriptSentences(source)
  const scripts = [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(([, body]) => body!)
  const templates = [...source.matchAll(/<template\b[^>]*>([\s\S]*?)<\/template>/g)].map(([, body]) => body!)
  return [
    ...scripts.flatMap(scriptSentences),
    ...templates.flatMap(templateSentences),
  ]
}

afterEach(() => {
  vi.resetModules()
  vi.doUnmock('@hubnx/phone')
})

test('no visible sentence outside src/place.ts names the browser, Safari or a tab without being listed', () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const files = globSync('src/**/*.{ts,vue}', { cwd: root, exclude: ['**/*.test.ts', 'src/place.ts'] })
  const unexpected: string[] = []
  for (const file of files) {
    const source = readFileSync(join(root, file), 'utf8')
    const allowed = ALLOWED[file] ?? []
    for (const sentence of visiblePlaceSentences(file, source)) {
      if (!allowed.some(pattern => pattern.test(sentence))) unexpected.push(`${file}: ${sentence}`)
    }
  }
  expect(unexpected).toEqual([])
})

test('src/place.ts keeps exact browser words in a browser and uses device/app words in the phone app', async () => {
  vi.doMock('@hubnx/phone', () => ({ phone: null }))
  const browser = await import('./place.ts')
  expect(browser.here).toBe('in this browser')
  expect(browser.thePlace).toBe('the browser')
  expect(browser.inThePlace).toBe('in the browser')
  expect(browser.thisPlace).toBe('This browser')
  expect(browser.conflictReason).toBe('because another tab updated the original')
  expect(browser.clearingNotice).toBe(
    'This browser can clear saved designs: Safari after 7 days without a visit, a private window when it closes. Keep a copy as a file.',
  )
  expect(browser.fontStorageError).toBe('Couldn’t save this font. Check browser storage and try again.')
  expect(browser.startStageError).toBe('Couldn’t open that file in this browser. Check browser storage settings and try again.')
  expect(browser.cutOnlyHereNotice).toBe('Your browser let only this tab keep what you cut. Paste it here, or bring it back with Undo.')

  for (const platform of ['ios', 'android'] as const) {
    vi.resetModules()
    vi.doMock('@hubnx/phone', () => ({ phone: platform }))
    const app = await import('./place.ts')
    expect(app.here).toBe('on this device')
    expect(app.thePlace).toBe('this device')
    expect(app.inThePlace).toBe('on this device')
    expect(app.thisPlace).toBe('This device')
    expect(app.conflictReason).toBe('because it was changed elsewhere')
    expect(app.clearingNotice).toBe('This device can clear saved designs when it runs out of space. Keep a copy as a file.')
    expect(app.fontStorageError).toBe('Couldn’t save this font. Free some space on this device and try again.')
    expect(app.startStageError).toBe('Couldn’t open that file. Free some space on this device and try again.')
    expect(app.cutOnlyHereNotice).toBe('Only this app could keep what you cut. Paste it here, or bring it back with Undo.')
    for (const value of Object.values(app)) expect(String(value)).not.toMatch(PLACE_WORD)
  }
})
