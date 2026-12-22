import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test, vi } from 'vitest'
import { decodeWithoutText, newPlaces, textToCode } from './text-to-code-plugin.ts'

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
  const source = readFileSync(decoder, 'utf8')
  expect(() => decodeWithoutText(source.replaceAll('AQ', 'AR'))).toThrow('woff2-encoder changed')
  expect(() => decodeWithoutText('export default (font) => font')).toThrow('woff2-encoder changed')
})

test('every way text becomes code is found, and asking what something is isn’t one', () => {
  for (const code of [
    'new Function("a", "return a")', 'x = Function(`return ${y}`)', 'eval(text)', 'make(Function, args)', 'Function()',
    'function run(code) { const result = eval(code); return result + 1 }', 'window.eval(text)', 'globalThis.Function(body)',
    'self["eval"](text)', 'console.log(...eval(code))', 'const make = Function', 'Function.apply(null, given)',
    'Function("return true")()', 'class Made extends Function {}', 'setTimeout("run()", 5)', 'window.setInterval(`run(${id})`)',
  ]) expect(textToCode(code), code).toHaveLength(1)
  for (const code of [
    'e instanceof Function', 'typeof Function', 'kind !== Function', 'Function.prototype.call.bind(f)', 'isFunction(x)',
    'this.Function(name)', 'a.eval(x)', 'reEval(x)', 'const props = { type: Function }', 'const node = { Function: 1 }',
    'const shown = "eval(x) and new Function(y)"', 'const shown = `eval(x)`', 'setTimeout(run, 5)', 'setTimeout(() => "text")',
  ]) expect(textToCode(code), code).toEqual([])
})

test('a known place is excused once, in its own module', () => {
  const zip = '/app/node_modules/.pnpm/jszip@3.10.1/node_modules/jszip/dist/jszip.min.js'
  const place = 'run = new Function("" + e)'
  expect(newPlaces([[zip, place], ['/app/src/empty.ts', null]])).toEqual([])
  expect(newPlaces([[zip, `${place}; ${place}`]])).toEqual([`${zip}: new Function("" + e)`])
  expect(newPlaces([[zip, 'new Function("" + other)']])).toEqual([`${zip}: new Function("" + other)`])
  expect(newPlaces([['/app/src/run.ts', place]])).toEqual(['/app/src/run.ts: new Function("" + e)'])
})
