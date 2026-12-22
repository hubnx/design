// The site's content policy refuses `eval` and `new Function` (script-src 'self' 'wasm-unsafe-eval'), so nothing the
// browser runs may turn text into code. Templates are built into trees for that (src/engine/template-tree.ts). Here:
// the WOFF2 decoder, which the engine loads for Figma Hand's stand-in and for a person's own WOFF2 font, is rewritten
// to call its functions directly, and a build that gains another such place stops.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { parseAst, type Plugin } from 'vite'

/** The decoder that `directCaller` was written for: woff2-encoder 2.0.0, dist/decompress.js, whole. */
const knownDecoder = '6910ba38d0a981513b297701d309fa2efc4f67a311815bcc4de5837085d2ee46'

/** Emscripten writes each exported function's caller as text (the decoder's `h:`). */
const writtenCaller = /function\(A,I,C,g,B,Q\)\{var G=I\.length;G<2&&P\("argTypes array size mismatch!.+?\}\)\(Function,m\)\.apply\(null,h\)\}/s

/** The same caller without text: what Emscripten itself writes when it is built with DYNAMIC_EXECUTION=0. */
const directCaller = `function(name,types,owner,invoke,target){
  var count=types.length-2,stack=types.slice(1).some(type=>type!==null&&type.destructorFunction===undefined);
  if(count<0)P("argTypes array size mismatch! Must at least get return value and 'this' types!");
  return function(...given){
    if(given.length!==count)P(\`function \${name} called with \${given.length} arguments, expected \${count}\`);
    var destructors=stack?[]:null,wired=given.map((value,i)=>types[i+2].toWireType(destructors,value));
    var result=invoke(target,...wired);
    if(stack)AQ(destructors);
    else wired.forEach((value,i)=>{if(types[i+2].destructorFunction!==null)types[i+2].destructorFunction(value)});
    if(types[0].name!=="void")return types[0].fromWireType(result);
  }
}`

/**
 * The shipped places that hold such code and never need it: the module, the text at the place, and why. Each line excuses
 * one place, so the same text a second time, or in another module, stops the build.
 */
const known: ReadonlyArray<readonly [module: string, text: string, why: string]> = [
  ['@open-pencil/design-jsx/dist/chunks/fields.js', 'new Function("React", "__helpers", `${aliases}\\nreturn function __render() {\\n${body}\\n}`)', 'the engine’s JSX text renderer: the editor places trees'],
  ['shaders/dist/core/index.js', 'new Function("return true")', 'typegpu asks, inside try, whether it may, and then takes its other path'],
  ['shaders/dist/core/index.js', 'new Function("output", "offset", "value", "littleEndian=true", "endOffset=output.byteLength", body)', 'that faster path, taken only after a yes'],
  ['@acemir/cssom/lib/errorUtils.js', 'eval(errorType)', 'the last resort after global and window, which have every error type'],
  ['jszip/dist/jszip.min.js', 'new Function("" + e)', 'setImmediate given text, which nothing does'],
  ['elkjs/lib/elk.bundled.js', '$wnd.Function', 'the compiler’s table of class names, never called'],
  ['elkjs/lib/elk-worker.min.js', '$wnd.Function', 'the same in its worker'],
  ['undici/lib/web/webidl/index.js', 'Function.call', 'binds Function.prototype’s own call'],
]

type Node = { type: string; start: number; end: number; [key: string]: any }
const makers = new Set(['eval', 'Function'])
const timers = new Set(['setTimeout', 'setInterval'])
const globals = new Set(['window', 'globalThis', 'self', 'global', 'top', 'parent', 'frames', '$wnd'])

/** The name a node reads from the global scope: `eval`, `window.eval` or `window['eval']`. */
function globalName(node: Node): string | undefined {
  if (node.type === 'Identifier') return node.name
  if (node.type !== 'MemberExpression' || !globals.has(node.object.name)) return
  return node.computed ? node.property.value : node.property.name
}

/** Asking what something is, or a name that isn't the global at all, turns nothing into code. */
function harmless(node: Node, parent: Node): boolean {
  switch (parent.type) {
    case 'BinaryExpression': return true
    case 'UnaryExpression': return parent.operator === 'typeof'
    case 'MemberExpression': return parent.object === node ? !parent.computed && parent.property.name === 'prototype' : !parent.computed
    // A name beside a colon, or Vue's `type: Function` for a prop.
    case 'Property': return (parent.key === node && !parent.computed && !parent.shorthand) || (parent.key.name === 'type' && !parent.computed)
    case 'MethodDefinition': case 'PropertyDefinition': return parent.key === node && !parent.computed
    case 'ImportSpecifier': return parent.imported === node
    case 'ExportSpecifier': return parent.exported === node
    default: return false
  }
}

const isText = (node?: Node): boolean => node?.type === 'TemplateLiteral' || (node?.type === 'Literal' && typeof node.value === 'string') ||
  (node?.type === 'BinaryExpression' && node.operator === '+' && (isText(node.left) || isText(node.right)))

/** Every place in `code` that could turn text into code: any use of the global `eval` or `Function`, or a timer given text. */
export function textToCode(code: string): string[] {
  if (!/\b(?:eval|Function|setTimeout|setInterval)\b/.test(code)) return []
  const found: string[] = []
  const visit = (node: Node, parent: Node) => {
    const name = globalName(node)
    const called = (parent.type === 'CallExpression' || parent.type === 'NewExpression') && parent.callee === node
    if (name && (makers.has(name) ? !harmless(node, parent) : timers.has(name) && called && isText(parent.arguments[0]))) {
      const place = called || (parent.type === 'MemberExpression' && parent.object === node) ? parent : node
      found.push(code.slice(place.start, place.end))
    }
    for (const value of Object.values(node)) {
      for (const child of Array.isArray(value) ? value : [value]) if (typeof child?.type === 'string') visit(child, node)
    }
  }
  const program = parseAst(code) as unknown as Node
  visit(program, program)
  return found
}

/** What a build's modules hold beyond the known places, as `module: text`. */
export function newPlaces(modules: ReadonlyArray<readonly [id: string, code: string | null]>): string[] {
  const left = new Set(known)
  return modules.flatMap(([id, code]) => textToCode(code ?? '').filter((text) => {
    const excuse = [...left].find((place) => place[1] === text && id.endsWith(`/node_modules/${place[0]}`))
    return !excuse || !left.delete(excuse)
  }).map((text) => `${id}: ${text.slice(0, 200)}`))
}

export function decodeWithoutText(code: string): string {
  if (createHash('sha256').update(code).digest('hex') !== knownDecoder) {
    throw new Error('woff2-encoder changed: check where scripts/text-to-code-plugin.ts rewrites its decoder, then its hash')
  }
  return code.replace(writtenCaller, () => directCaller)
}

export function textToCodePlugin(): Plugin {
  return {
    name: 'design-no-text-to-code',
    apply: 'build',
    load: {
      filter: { id: /\/node_modules\/woff2-encoder\/dist\/decompress\.js$/ },
      handler: (id) => ({ code: decodeWithoutText(readFileSync(id, 'utf8')), map: null }),
    },
    generateBundle(_, bundle) {
      const found = newPlaces(Object.values(bundle).flatMap((file) =>
        file.type === 'chunk' ? Object.entries(file.modules).map(([id, module]) => [id, module.code] as const) : []))
      if (found.length) this.error(`The content policy refuses text turned into code. New here:\n${found.join('\n')}`)
    },
  }
}
