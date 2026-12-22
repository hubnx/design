// The site's content policy refuses `eval` and `new Function` (script-src 'self' 'wasm-unsafe-eval'), so nothing the
// browser runs may turn text into code. Templates are built into trees for that (src/engine/template-tree.ts). Here:
// the WOFF2 decoder, which the engine loads for Figma Hand's stand-in and for a person's own WOFF2 font, is rewritten
// to call its functions directly, and a build that gains another such place stops.
import type { Plugin } from 'vite'

/** Emscripten writes each exported function's caller as text (woff2-encoder 2.0.0, dist/decompress.js › `h:`). */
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

/** Places that hold such code but never run it here. Each is matched on the text at the call. */
const neverRun: ReadonlyArray<readonly [RegExp, string]> = [
  [/^Function\(\s*[`"']React[`"'],/, 'the engine’s JSX text renderer: the editor places trees'],
  [/^eval\(code\);/, 'text the engine’s JSX compiler would write for hot reload, which is off'],
  [/^Function\(\s*[`"']return true[`"']\)/, 'typegpu asks, inside try, whether it may, and takes its other path'],
  [/^Function\(\s*[`"']output[`"'],/, 'that faster path, taken only after a yes'],
  [/^eval\(errorType\)/, 'an error polyfill’s last resort, after global and window'],
  [/^Function\(\s*(?:``|""|'')\s*\+/, 'setImmediate given text, which nothing does'],
]

/** Every place in `code` that would turn text into code and isn't known never to run. */
export function textToCode(code: string): string[] {
  const calls = /(?<![\w$.])(?:Function|eval)\((?!\))|\(Function,/g
  return [...code.matchAll(calls)]
    .map(({ index }) => code.slice(index, index + 100))
    .filter((text) => !neverRun.some(([known]) => known.test(text)))
}

export function decodeWithoutText(code: string): string {
  const rewritten = code.replace(writtenCaller, () => directCaller)
  if (rewritten === code) throw new Error('woff2-encoder changed: scripts/text-to-code-plugin.ts no longer finds where it writes code as text')
  return rewritten
}

export function textToCodePlugin(): Plugin {
  return {
    name: 'design-no-text-to-code',
    apply: 'build',
    transform: {
      filter: { id: /woff2-encoder\/dist\/decompress\.js/ },
      handler: (code) => ({ code: decodeWithoutText(code), map: null }),
    },
    generateBundle(_, bundle) {
      const found = Object.values(bundle).flatMap((file) =>
        file.type === 'chunk' ? textToCode(file.code).map((text) => `${file.fileName}: ${text}`) : [])
      if (found.length) this.error(`The content policy refuses text turned into code. New here:\n${found.join('\n')}`)
    },
  }
}
