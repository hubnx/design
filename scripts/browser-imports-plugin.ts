import { parseSync, type Plugin } from 'vite'

// A package by its name: "vue", not "./vue-aaa.js" or "node:fs", which only code for Node reaches, or an address made up as the app runs.
const BY_NAME = /^(["'`])(?![./]|[a-z][a-z+.-]*:|\$\{)(.+)\1$/

/** What the code's own import() expressions ask for. Comments and texts hold the same words: `@param {import('net').Socket}`. */
function dynamicImports(file: string, code: string) {
  return parseSync(file, code).module.dynamicImports.map(({ moduleRequest: { start, end } }) => code.slice(start, end))
}

/**
 * Stops a build that would import a package by its name. A browser can't load one, while Node, where the tests run, finds
 * it, so nothing else notices: Elements had no icons on the site for that reason.
 */
export function browserImportsPlugin(): Plugin {
  return {
    name: 'design-browser-imports',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue
        const names = dynamicImports(chunk.fileName, chunk.code).flatMap((source) => BY_NAME.exec(source)?.[2] ?? [])
        if (names.length) this.error(`${chunk.fileName} imports ${names.join(' and ')} by name, which no browser can load.`)
      }
    },
  }
}
