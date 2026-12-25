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

const asPropTypes = 'type: [\n\t\t\t\tString,\n\t\t\t\tObject,\n\t\t\t\tFunction\n\t\t\t]'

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
  ['reka-ui/dist/RovingFocus/RovingFocusGroup.js', asPropTypes, 'Vue checks the as prop against these component types'],
  ['reka-ui/dist/Tree/TreeRoot.js', asPropTypes, 'the same as prop on the layer tree'],
]

type Node = { type: string; start: number; end: number; [key: string]: any }
const makers = new Set(['eval', 'Function'])
const timers = new Set(['setTimeout', 'setInterval'])
const globals = new Set(['window', 'globalThis', 'self', 'global', 'top', 'parent', 'frames'])

// A scope inherits its enclosing bindings. Only a constant keeps its initializer and the scope it was written in.
type Scope = { [name: string]: { init?: Node; scope: Scope; global?: boolean; timer?: boolean } }

function constant(node: Node, scope: Scope) {
  const seen = new Set<Node>()
  while (node.type === 'Identifier' && !seen.has(node)) {
    const binding = scope[node.name]
    if (!binding?.init) break
    seen.add(node)
    node = binding.init
    scope = binding.scope
  }
  return { node, scope }
}

/** Only fixed names count. A name assembled at runtime is outside this guard. */
function propertyName(node: Node, scope: Scope): string | undefined {
  let key = node.property ?? node.key
  if (!key) return
  if (!node.computed && key.type === 'Identifier') return key.name
  if (key.type === 'Identifier') key = constant(key, scope).node
  if (key.type === 'Literal') return key.value
  if (key.type === 'TemplateLiteral' && !key.expressions.length) return key.quasis[0].value.cooked
}

function objectProperty(source: Node, name: string, scope: Scope) {
  const object = constant(source, scope)
  if (object.node.type !== 'ObjectExpression') return
  const property = object.node.properties.findLast((p: Node) => propertyName(p, object.scope) === name)
  if (property) return { init: property.value as Node, scope: object.scope }
}

function isGlobal(node: Node, scope: Scope, kind: 'global' | 'timer' = 'global', seen = new Set<Node>()): boolean {
  if (seen.has(node)) return false
  seen.add(node)
  const matches = (value: Node) => isGlobal(value, scope, kind, seen)
  if (node.type === 'ChainExpression') return matches(node.expression)
  if (node.type === 'ConditionalExpression') return matches(node.consequent) || matches(node.alternate)
  if (node.type === 'LogicalExpression') return matches(node.left) || matches(node.right)
  const names = kind === 'global' ? globals : timers
  if (node.type === 'MemberExpression') return names.has(propertyName(node, scope) ?? '') && isGlobal(node.object, scope, 'global', seen)
  if (node.type !== 'Identifier') return false
  const binding = scope[node.name]
  if (!binding) return names.has(node.name)
  return binding[kind] ?? (!!binding.init && isGlobal(binding.init, binding.scope, kind, seen))
}

/** Asking what something is, or a name that isn't the global at all, turns nothing into code. */
function harmless(node: Node, parent: Node, scope: Scope): boolean {
  switch (parent.type) {
    case 'BinaryExpression': return true
    case 'UnaryExpression': return parent.operator === 'typeof'
    case 'MemberExpression': return parent.object === node ? propertyName(parent, scope) === 'prototype' : !parent.computed
    case 'Property':
      if (parent.value === node) return propertyName(parent, scope) === 'type' && node.type === 'Identifier' && node.name === 'Function'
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
  // A function can refer to declarations below it. Seed those bindings after scope discovery,
  // then replay the initializers alongside assignments and reads in source order.
  const declarations: Array<() => void> = []
  const checks: Array<() => void> = []
  const report = (place: Node) => found.push(code.slice(place.start, place.end))

  // ELK, for example, assigns its local $wnd from window, global or self.
  function readPattern(
    pattern: Node, source: Node, scope: Scope, write: 'const' | 'assign' | 'possible', phase: 'declare' | 'check' = 'check',
  ) {
    if (pattern.type === 'Identifier') {
      const binding = scope[pattern.name]
      if (!binding) return
      // A nested function or a conditional write may never run. Only a definite write replaces an alias.
      const possible = write === 'possible' || binding.scope !== scope
      binding.global = isGlobal(source, scope) || (possible && binding.global)
      binding.timer = isGlobal(source, scope, 'timer') || (possible && binding.timer)
      return
    }
    if (pattern.type !== 'ObjectPattern') return
    for (const property of pattern.properties) {
      const name = propertyName(property, scope)
      if (!name) continue
      const target = property.value.type === 'AssignmentPattern' ? property.value.left : property.value
      if (phase === 'check' && makers.has(name) && isGlobal(source, scope)) report(property)
      if (globals.has(name)) readPattern(target, source, scope, write, phase)
      if (target.type !== 'Identifier' || !scope[target.name]) continue
      if (timers.has(name)) scope[target.name].timer = isGlobal(source, scope)
      if (write === 'const') {
        const value = objectProperty(source, name, scope)
        if (value) scope[target.name] = value
      }
    }
  }

  function visit(node: Node, parent: Node, outer: Scope, functionScope: Scope, place: Node, grandparent?: Node) {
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
      case 'VariableDeclarator': {
        bind(node.id, parent.kind === 'var' ? functionScope : scope)
        if (!node.init) break
        const write = parent.kind === 'const' ? 'const' : 'assign'
        if (node.id.type === 'Identifier' && write === 'const') scope[node.id.name].init = node.init
        else declarations.push(() => readPattern(node.id, node.init, scope, write, 'declare'))
        checks.push(() => readPattern(node.id, node.init, scope, write))
        break
      }
    }
    if (node.params) {
      scope = Object.create(scope)
      bind(node.id)
      for (const param of node.params) bind(param)
    }

    const called = (parent.type === 'CallExpression' || parent.type === 'NewExpression') && parent.callee === node
    const member = node.type === 'MemberExpression'
    if (member || (node.type === 'Identifier' && (called || makers.has(node.name)))) {
      checks.push(() => {
        const name = member ? propertyName(node, scope) : node.name
        if (makers.has(name) && !harmless(node, parent, scope)) {
          if (member ? !isGlobal(node.object, scope) : name in scope) return
          if (parent.type === 'ArrayExpression' && grandparent?.type === 'Property') report(grandparent)
          else report(called ? parent : place)
        } else if (called && name === 'type' && member) {
          // Vue prop declarations store Function as metadata. Calling that value still constructs code.
          const value = objectProperty(node.object, name, scope)
          if (value?.init.type === 'Identifier' && value.init.name === 'Function' && !('Function' in value.scope)) report(parent)
        } else if (called && (!member || timers.has(name)) && isText(parent.arguments[0], scope) && isGlobal(node, scope, 'timer')) {
          report(parent)
        }
      })
    }
    for (const value of Object.values(node)) {
      for (const child of Array.isArray(value) ? value : [value]) if (typeof child?.type === 'string') {
        const chain = child === node.object || child === node.callee
        visit(child, node, child === node.discriminant ? outer : scope, functionScope, chain ? place : child, parent)
      }
    }
    if (node.type === 'AssignmentPattern' || (node.type === 'AssignmentExpression' && node.operator === '=')) {
      const direct = parent.type === 'ExpressionStatement' && (grandparent?.type === 'Program' || grandparent?.type === 'BlockStatement')
      checks.push(() => readPattern(node.left, node.right, scope, direct ? 'assign' : 'possible'))
    }
  }
  const program = parseAst(code) as unknown as Node
  const root = Object.create(null)
  visit(program, program, root, root, program)
  for (const declare of declarations) declare()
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
