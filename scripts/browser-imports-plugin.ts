import type { Plugin } from 'vite'

// An import() of a package by its name: `import("vue")`, not `import("./vue-aaa.js")` or `import("node:fs")`, which only
// code for Node reaches.
const BY_NAME = /\bimport\(\s*(["'`])(?![./]|[a-z][a-z+.-]*:)([^"'`]+)\1/g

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
        const names = [...chunk.code.matchAll(BY_NAME)].map((match) => match[2])
        if (names.length) this.error(`${chunk.fileName} imports ${names.join(' and ')} by name, which no browser can load.`)
      }
    },
  }
}
