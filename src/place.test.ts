// Rule: every visible sentence in the editor that names the browser, Safari or a tab
// comes from src/place.ts so the phone app never talks about a browser.
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, test, vi } from 'vitest'
import { babelParse, parse } from 'vue/compiler-sfc'

const PLACE_WORD = /\b(browser|safari|tab)\b/i

// The short list of non-place matches in src/ that intentionally mention browser or Tab.
const ALLOWED: Readonly<Record<string, readonly RegExp[]>> = {
  // Browser-only download fallback; never called in the phone app.
  'src/download/download.ts': [/^Couldn’t start the download\. Check your browser’s download settings and try again\.$/],
  // The keyboard Tab key, not a browser tab.
  'src/editor/EditorCanvas.vue': [/^Enter opens or edits a layer\. Tab goes to the next\. F6 goes to its settings\. Esc lets go\.$/],
  // Design mockup frame element name ("Browser window", beside "Phone" and "Photo print").
  'src/engine/elements.ts': [/^Browser window$/],
  // The page that hands out the phone app: on the website only.
  'src/pages/app-content.ts': [/^<p>There is no app for iPhone and iPad yet\. On those, <a href="\/">design in the browser<\/a>\.<\/p>$/],
  // Build-time website SEO descriptions outside the editor.
  'src/pages/job-content.ts': [/templates you can edit in your browser/],
  'src/pages/seo.ts': [/^hubnx Design is a free design app in your browser,/, /^Open and edit a \.fig file in your browser,/, /^Web browser, iOS, iPadOS, Android$/],
  'src/pages/start-content.ts': [/Make posts, thumbnails, flyers, posters, banners, invitations, logos and slides in your browser\./],
  // Template pages open the web editor. The phone build excludes their shell.
  'src/pages/template-content.ts': [
    /^, \. Change the words in your browser, then download it\. No account, no watermark\.$/,
    /^Change the words, the colors and the pictures in your browser, then download it\. No account, no watermark\.$/,
    /^Press Edit this template\. It opens in your browser, with nothing to install\.$/,
  ],
  // Build-time website-to-phone HTML replacements that strip browser wording for the phone build.
  'src/pages/phone-pages.ts': [
    /^A free design app in your browser\. No account, and no watermark on any download\.$/,
    /^Your designs stay in this browser\. It can clear them \(Safari after 7 days without a visit\), so keep a copy with Save as file\.$/,
    /^you can try Design in your browser without creating an account\.$/,
  ],
  // Internal storage errors caught and replaced before display.
  'src/pending-file.ts': [/^Browser storage isn’t available\.$/, /^Couldn’t open browser storage\.$/],
  'src/storage/browser-store.ts': [
    /^Browser storage request failed\.$/,
    /^Browser storage request was aborted\.$/,
    /^Browser storage isn’t available\.$/,
    /^Couldn’t open browser storage\.$/,
  ],
}

const VISIBLE_ATTRS = new Set(['title', 'aria-label', 'aria-description', 'placeholder', 'alt'])

function recordIfPlace(found: string[], raw: string) {
  const text = raw.replace(/\s+/g, ' ').trim()
  if (text.includes(' ') && PLACE_WORD.test(text)) found.push(text)
}

function scriptSentences(code: string, expression = false): string[] {
  const found: string[] = []
  const parseOptions = { sourceType: 'module' as const, plugins: ['typescript' as const] }
  let ast: unknown
  try { ast = babelParse(expression ? `(${code})` : code, parseOptions) }
  catch { ast = babelParse(code, parseOptions) }
  function visit(node: unknown) {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { for (const item of node) visit(item); return }
    const item = node as Record<string, unknown>
    if (item.type === 'StringLiteral' && typeof item.value === 'string') {
      recordIfPlace(found, item.value)
      return
    }
    if (item.type === 'TemplateLiteral' && Array.isArray(item.quasis) && Array.isArray(item.expressions)) {
      const staticText = (item.quasis as { value: { cooked?: string | null; raw: string } }[])
        .map(quasi => quasi.value.cooked ?? quasi.value.raw).join(' ')
      recordIfPlace(found, staticText)
      for (const expr of item.expressions) visit(expr)
      return
    }
    for (const [key, value] of Object.entries(item)) {
      if (key === 'loc' || key === 'start' || key === 'end' || key === 'tokens' || key === 'comments' || key === 'extra') continue
      visit(value)
    }
  }
  visit(ast)
  return found
}

type TemplateNode = {
  type: number
  name?: string
  content?: string | TemplateNode
  value?: { content: string }
  exp?: { type: number; content: string }
  props?: TemplateNode[]
  children?: (TemplateNode | string)[]
}

function walkTemplate(node: TemplateNode, found: string[]) {
  if (node.props) {
    for (const prop of node.props) {
      if (prop.type === 6 && prop.name && VISIBLE_ATTRS.has(prop.name) && prop.value) {
        recordIfPlace(found, prop.value.content)
      } else if (prop.type === 7 && prop.name !== 'for' && prop.name !== 'slot' && prop.exp?.content) {
        found.push(...scriptSentences(prop.exp.content, true))
      }
    }
  }
  if (!node.children) return
  let textRun = ''
  const flushRun = () => {
    if (textRun) recordIfPlace(found, textRun)
    textRun = ''
  }
  for (const child of node.children) {
    if (typeof child === 'string') {
      textRun += child
    } else if (child.type === 2 && typeof child.content === 'string') {
      textRun += child.content
    } else if (child.type === 5 && typeof child.content === 'object' && typeof child.content?.content === 'string') {
      textRun += ' '
      found.push(...scriptSentences(child.content.content, true))
    } else {
      flushRun()
      walkTemplate(child, found)
    }
  }
  flushRun()
}

function visiblePlaceSentences(file: string, source: string): string[] {
  if (!file.endsWith('.vue')) return scriptSentences(source)
  const { descriptor } = parse(source, { filename: file })
  const found: string[] = []
  if (descriptor.script?.content) found.push(...scriptSentences(descriptor.script.content))
  if (descriptor.scriptSetup?.content) found.push(...scriptSentences(descriptor.scriptSetup.content))
  if (descriptor.template?.ast) walkTemplate(descriptor.template.ast as unknown as TemplateNode, found)
  return found
}

afterEach(() => {
  vi.resetModules()
  vi.doUnmock('@hubnx/phone')
})

test('the wording check catches browser words after nested </template> tags and inside Vue interpolations', () => {
  const sample = `<template>
  <div>
    <template v-if="ok"><span>Clean</span></template>
    <p>Saved in this browser.</p>
    <span>{{ status === 'saved' ? \`Saved in this browser\` : 'Saving…' }}</span>
    <button title="Open in another tab" :aria-label="'Keep in Safari'">Go</button>
  </div>
</template>`
  const found = visiblePlaceSentences('src/Sample.vue', sample)
  expect(found).toContain('Saved in this browser.')
  expect(found).toContain('Saved in this browser')
  expect(found).toContain('Open in another tab')
  expect(found).toContain('Keep in Safari')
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
