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

test.each([
  'const { eval: run } = window; run(body)',
  'const { Function: make } = self; make(body)',
  'window.parent.eval(body)',
  'const { top: { [`Function`]: make } } = globalThis',
  '({ "eval": run } = frames.parent)',
  'const { parent: frame } = window; frame.Function(body)',
  'window[`eval`](body)',
  String.raw`window["\x65val"](body)`,
  String.raw`self["\u0046unction"](body)`,
  String.raw`\u0065val(body)`,
  'top?.frames["self"].Function(body)',
  'const o = { type: eval }; o.type(body)',
  'const o = { type: window.Function }',
  'const o = { Function }',
  'function run(x = Function(body)) { var Function = local }',
  'switch (Function(body)) { case 1: let Function }',
  'let frame; if (worker) frame = self; else frame = window; frame.eval(body)',
  'const root = typeof window === "undefined" ? self : window; new root.Function("return 1")',
  'const root = flag ? local : self; root.eval(body)',
  'const key = "eval"; window[key](body)',
  'const o = { type: Function }; o.type(body)',
])('finds one global read in %s', (code) => {
  expect(textToCode(code)).toHaveLength(1)
})

test.each([
  'setTimeout(flag ? "a()" : "b()", 0)',
  'const task = "tick()"; setInterval(task, 1000)',
  'setInterval(flag ? run : `tick(${n})`, 5)',
  'setTimeout("tick()" || run)',
  'setTimeout(flag && "tick()")',
  'setTimeout(run ?? "tick()")',
  'const suffix = ")"; const task = prefix + suffix; function f(suffix) { window.top.setTimeout(task) }',
  String.raw`window["\x73etInterval"]("tick()")`,
  'function schedule() { setTimeout(task) } const task = "tick()"',
  'const { setTimeout } = window; setTimeout("tick()", 0)',
  'const { setInterval: repeat } = self; repeat("tick()", 1000)',
  'const delay = window.setTimeout; delay("tick()", 0)',
  'const delay = setTimeout; delay("tick()", 0)',
  'const { task } = { task: "tick()" }; setInterval(task, 1000)',
])('finds a possible text timer in %s', (code) => {
  expect(textToCode(code)).toHaveLength(1)
})

test.each([
  'const props = { "type": Function }',
  'Function["prototype"].call.bind(f)',
  'function run(Function, body) { return Function(body) }',
  'function run(window) { return window.eval(body) }',
  'function run() { Function(body); if (flag) { var Function = fn } }',
  '{ const window = other; window.Function(body) }',
  'let Function = fn; Function(body)',
  'function Function() {} Function(body)',
  'const f = function Function() { return Function(body) }',
  'class Function {} new Function()',
  'const C = class Function { static f() { return Function } }',
  'import { other as Function } from "pkg"; Function(body)',
  'import window from "pkg"; window.eval(body)',
  'try {} catch ({err: Function}) { Function(body) }',
  'const { Function } = local; Function(body)',
  'const f = ([Function], ...args) => Function(...args)',
  'function f(setTimeout) { setTimeout("tick()") }',
  'function f($wnd) { $wnd.Function(body) }',
  'const f = (window) => window["eval"](body)',
])('leaves a harmless or local name alone in %s', (code) => {
  expect(textToCode(code)).toEqual([])
})

test('reassigning a global alias leaves only its earlier global call', () => {
  expect(textToCode('let target = window; target.eval(first); target = local; target.eval(body)'))
    .toEqual(['target.eval(first)'])
})

test('a possible overwrite keeps the global path and a saved alias keeps its value', () => {
  expect(textToCode(`
    let target = window
    const saved = target
    if (flag) target = local
    target.eval(first)
    target = local
    target.eval(second)
    saved.eval(third)
  `)).toEqual(['target.eval(first)', 'saved.eval(third)'])
})

test('timer aliases respect their declaring scope, local overrides and callbacks', () => {
  expect(textToCode(`
    const { setTimeout: later } = window
    later(run, 0)
    function schedule(later) { later("local()", 0) }
    { const { setTimeout: later } = local; later("local()", 0) }
    later("tick()", 0)
  `)).toEqual(['later("tick()", 0)'])
})

test('a function can use global aliases and destructured constants declared below it', () => {
  expect(textToCode(`
    function run() { root.eval(body); later(task, 0) }
    let root = window
    const { setTimeout: later } = root
    const { task } = { task: "tick()" }
    run()
  `)).toEqual(['root.eval(body)', 'later(task, 0)'])
})

test('only the complete Undici binding is excused, once', () => {
  const id = '/app/node_modules/undici/lib/web/webidl/index.js'
  const binding = 'Function.call.bind(Function.prototype[Symbol.hasInstance])'
  expect(newPlaces([[id, binding]])).toEqual([])
  expect(newPlaces([[id, `${binding}; ${binding}`]])).toEqual([`${id}: ${binding}`])
  for (const change of ['Function.call(null, body)', 'Function.call.bind(null, body)', `${binding}(body)`]) {
    expect(newPlaces([[id, change]])).toEqual([`${id}: ${change}`])
  }
})

test.each(['RovingFocus/RovingFocusGroup', 'Tree/TreeRoot'])('only the as prop type list is excused in %s', (module) => {
  const id = `/app/node_modules/reka-ui/dist/${module}.js`
  const types = 'type: [\n\t\t\t\tString,\n\t\t\t\tObject,\n\t\t\t\tFunction\n\t\t\t]'
  const props = `({ as: { ${types}, required: false } })`
  expect(newPlaces([[id, props]])).toEqual([])
  expect(newPlaces([[id, `${props}; ${props}; call(Function)`]])).toEqual([`${id}: ${types}`, `${id}: Function`])
  expect(newPlaces([[id, props.replace('Function', 'Function(body)')]])).toEqual([`${id}: Function(body)`])
})

test('a computed name must be fixed and a prop type must be a bare Function', () => {
  expect(textToCode('window["ev" + "al"](body); self[`eval${suffix}`](body)')).toEqual([])
  expect(textToCode('const props = { type: Function(body), other: { type: eval } }')).toEqual(['Function(body)', 'eval'])
})

test('only the timer with text in its own scope is flagged', () => {
  expect(textToCode(`
    const task = "tick()"
    function run(task) { setTimeout(task) }
    { const task = flag ? run : () => "tick()"; setTimeout(task || run) }
    const cycle = cycle; setTimeout(cycle)
    setTimeout(task, 1)
  `)).toEqual(['setTimeout(task, 1)'])
})

test('a local binding ends at the boundary of its scope', () => {
  expect(textToCode(`
    for (const window of frames) window.eval(body)
    try {} catch (Function) { Function(body) }
    { class Function {} }
    window.eval(body)
    Function(body)
  `)).toEqual(['window.eval(body)', 'Function(body)'])
})
