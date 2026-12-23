// The site's content policy refuses `eval` and `new Function` (script-src 'self' 'wasm-unsafe-eval'), so nothing the
// browser runs may turn text into code. Templates are built into trees for that (src/engine/template-tree.ts). Here:
// the WOFF2 decoder, which the engine loads for Figma Hand's stand-in and for a person's own WOFF2 font, is rewritten
// to call its functions directly, and a build that gains another such place stops.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { parseAst, type Plugin } from 'vite'
import { extractIdentifiers } from 'vue/compiler-sfc'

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
  ['undici/lib/web/webidl/index.js', 'Function.call.bind(Function.prototype[Symbol.hasInstance])', 'binds Function.prototype’s own call'],
]

type Node = { type: string; start: number; end: number; [key: string]: any }
const makers = new Set(['eval', 'Function'])
const timers = new Set(['setTimeout', 'setInterval'])
const globals = new Set(['window', 'globalThis', 'self', 'global', 'top', 'parent', 'frames'])

/** Only fixed names count. A name assembled at runtime is outside this guard. */
function propertyName(node: Node): string | undefined {
  const key = node.property ?? node.key
  if (!node.computed && key?.type === 'Identifier') return key.name
  if (key?.type === 'Literal') return key.value
  if (key?.type === 'TemplateLiteral' && !key.expressions.length) return key.quasis[0].value.cooked
}

// A scope inherits its enclosing bindings. Only a constant keeps its initializer and the scope it was written in.
type Scope = { [name: string]: { init?: Node; scope: Scope; global?: boolean } }

function globalObject(node: Node, scope: Scope, seen = new Set<Node>()): boolean {
  if (node.type === 'ChainExpression') return globalObject(node.expression, scope, seen)
  if (node.type === 'MemberExpression') return globals.has(propertyName(node) ?? '') && globalObject(node.object, scope, seen)
  if (node.type !== 'Identifier') return false
  const binding = scope[node.name]
  if (!binding) return globals.has(node.name)
  if (binding.global) return true
  if (!binding.init || seen.has(binding.init)) return false
  seen.add(binding.init)
  return globalObject(binding.init, binding.scope, seen)
}

/** Asking what something is, or a name that isn't the global at all, turns nothing into code. */
function harmless(node: Node, parent: Node): boolean {
  switch (parent.type) {
    case 'BinaryExpression': return true
    case 'UnaryExpression': return parent.operator === 'typeof'
    case 'MemberExpression': return parent.object === node ? propertyName(parent) === 'prototype' : !parent.computed
    case 'Property':
      if (parent.value === node) return propertyName(parent) === 'type' && node.type === 'Identifier' && node.name === 'Function'
      return !parent.computed
    case 'MethodDefinition': case 'PropertyDefinition': return parent.key === node && !parent.computed
    case 'ImportSpecifier': return parent.imported === node
    case 'ExportSpecifier': return parent.exported === node
    default: return parent.label === node
  }
}

function isText(node: Node | undefined, scope: Scope, seen = new Set<Node>()): boolean {
  if (!node || seen.has(node)) return false
  seen.add(node)
  if (node.type === 'Identifier') {
    const binding = scope[node.name]
    return !!binding && isText(binding.init, binding.scope, seen)
  }
  if (node.type === 'ConditionalExpression') return isText(node.consequent, scope, seen) || isText(node.alternate, scope, seen)
  if (node.type === 'LogicalExpression' || (node.type === 'BinaryExpression' && node.operator === '+')) {
    return isText(node.left, scope, seen) || isText(node.right, scope, seen)
  }
  return node.type === 'TemplateLiteral' || (node.type === 'Literal' && typeof node.value === 'string')
}

/** Every place in `code` that could turn text into code: any use of the global `eval` or `Function`, or a timer given text. */
export function textToCode(code: string): string[] {
  if (!/\b(?:eval|Function|setTimeout|setInterval)\b|\\/.test(code)) return []
  const found: string[] = []
  // A later declaration can shadow an earlier read. Defer only the possible findings until all scopes are filled.
  const aliases: Array<() => void> = []
  const checks: Array<() => void> = []
  const report = (place: Node) => found.push(code.slice(place.start, place.end))

  // ELK, for example, assigns its local $wnd from window, global or self.
  function readPattern(pattern: Node, source: Node, scope: Scope) {
    if (pattern.type === 'AssignmentPattern') pattern = pattern.left
    if (pattern.type === 'Identifier') aliases.push(() => {
      const binding = scope[pattern.name]
      if (binding && globalObject(source, scope)) binding.global = true
    })
    if (pattern.type !== 'ObjectPattern') return
    for (const property of pattern.properties) {
      const name = propertyName(property)
      if (name && makers.has(name)) checks.push(() => { if (globalObject(source, scope)) report(property) })
      if (name && globals.has(name)) readPattern(property.value, source, scope)
    }
  }

  function visit(node: Node, parent: Node, outer: Scope, functionScope: Scope, place: Node) {
    let scope = outer
    const bind = (pattern: Parameters<typeof extractIdentifiers>[0], target: Scope = scope) => {
      if (pattern) for (const id of extractIdentifiers(pattern)) target[id.name] = { scope }
    }
    switch (node.type) {
      case 'ClassDeclaration': case 'FunctionDeclaration': bind(node.id); break
      case 'ClassExpression': scope = Object.create(scope); bind(node.id); break
      case 'StaticBlock': case 'BlockStatement': case 'ForStatement': case 'ForOfStatement': case 'ForInStatement': case 'SwitchStatement':
        scope = Object.create(scope)
        if (node.type === 'StaticBlock' || (parent.params && node === parent.body)) functionScope = scope
        break
      case 'CatchClause': scope = Object.create(scope); bind(node.param); break
      case 'ImportDeclaration': for (const specifier of node.specifiers) bind(specifier.local); break
      case 'VariableDeclarator':
        bind(node.id, parent.kind === 'var' ? functionScope : scope)
        if (node.id.type === 'Identifier' && parent.kind === 'const') scope[node.id.name].init = node.init
        else if (node.init) readPattern(node.id, node.init, scope)
        break
      case 'AssignmentExpression': case 'AssignmentPattern':
        if (!node.operator || node.operator === '=') readPattern(node.left, node.right, scope)
        break
    }
    if (node.params) {
      scope = Object.create(scope)
      bind(node.id)
      for (const param of node.params) bind(param)
    }

    const name = node.type === 'MemberExpression' ? propertyName(node) : node.type === 'Identifier' && node.name
    const called = (parent.type === 'CallExpression' || parent.type === 'NewExpression') && parent.callee === node
    if (name && (makers.has(name) ? !harmless(node, parent) : timers.has(name) && called)) {
      checks.push(() => {
        if (node.type === 'Identifier' ? name in scope : !globalObject(node.object, scope)) return
        if (makers.has(name) || isText(parent.arguments[0], scope)) report(called ? parent : place)
      })
    }
    for (const value of Object.values(node)) {
      for (const child of Array.isArray(value) ? value : [value]) if (typeof child?.type === 'string') {
        const chain = child === node.object || child === node.callee
        visit(child, node, child === node.discriminant ? outer : scope, functionScope, chain ? place : child)
      }
    }
  }
  const program = parseAst(code) as unknown as Node
  const root = Object.create(null)
  visit(program, program, root, root, program)
  for (const mark of aliases) mark()
  for (const check of checks) check()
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
