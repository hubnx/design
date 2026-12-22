import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test, vi } from 'vitest'
import { decodeWithoutText, textToCode } from './text-to-code-plugin.ts'

// The decoder and the font as the engine has them: neither is our own dependency.
const engine = createRequire(createRequire(import.meta.url).resolve('@open-pencil/core'))
const decoder = engine.resolve('woff2-encoder/decompress')
const caveat = readFileSync('node_modules/@open-pencil/core/assets/CaveatVariable.woff2')

type Decode = (font: Uint8Array) => Promise<Uint8Array>
const load = async (file: string): Promise<Decode> => (await import(/* @vite-ignore */ pathToFileURL(file).href)).default

test('the WOFF2 decoder gives the same font while text can’t become code', async () => {
  const expected = await (await load(decoder))(caveat)
  const folder = mkdtempSync(join(tmpdir(), 'design-woff2-'))
  const refuse = () => { throw new EvalError('Code generation from strings disallowed') }
  try {
    const file = join(folder, 'decompress.mjs')
    writeFileSync(file, decodeWithoutText(readFileSync(decoder, 'utf8')))
    vi.stubGlobal('Function', new Proxy(Function, { construct: refuse, apply: refuse, get: (target, key) => Reflect.get(target, key) }))
    const font = await (await load(file))(caveat)
    expect(font.length).toBeGreaterThan(300_000)
    expect(Buffer.from(font).equals(Buffer.from(expected))).toBe(true)
  } finally {
    vi.unstubAllGlobals()
    rmSync(folder, { recursive: true })
  }
})

test('a changed decoder stops the build instead of shipping one the policy refuses', () => {
  expect(() => decodeWithoutText('export default (font) => font')).toThrow('woff2-encoder changed')
})

test('a new place that turns text into code is found, the known ones that never run are not', () => {
  for (const code of ['new Function("a","return a")', 'x=Function(`return ${y}`)', 'eval(text)', 'make(Function,args)']) {
    expect(textToCode(code), code).toHaveLength(1)
  }
  for (const code of [
    'Function(`React`,`__helpers`,`x`)', 'try{Function(`return true`),a=!0}catch{}', 'window[errorType]||eval(errorType)',
    'e instanceof Function', 'typeof Function', 'isFunction(x)', 'a.eval(x)', 'reEval(x)', 'function(){}',
  ]) expect(textToCode(code), code).toEqual([])
})
