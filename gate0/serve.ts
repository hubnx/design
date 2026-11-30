// Serves dist/ brotli-compressed, as files uploaded already compressed would be, so Gate 0's load timings are
// honest. Everything is compressed before the server says it is ready: compressing the 7 MB canvaskit.wasm on
// its first request took longer than the page waits (a false hang, 2026-11-29).
// Run: pnpm exec node gate0/serve.ts <port> [isolated]. With `isolated`, pages are cross-origin isolated (the headers
// hubnx Photo's picture models need for threads), to check the engine still loads under them. It is `require-corp`,
// not `credentialless`, because Safari supports only require-corp (Photo's finding, 2026-11-30; docs/gate0.md).
// Safari asks for brotli only over HTTPS, so on this plain-HTTP server it downloads every file uncompressed.
import { createServer } from 'node:http'
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs'
import { join, extname, normalize } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'

const root = new URL('../dist/', import.meta.url).pathname
const port = Number(process.argv[2] ?? 4172)
const isolated = process.argv[3] === 'isolated'
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' }
const compressed = new Map<string, Buffer>()
const compressible = (file: string) => !['.woff2', '.png'].includes(extname(file))
for (const name of readdirSync(root, { recursive: true }) as string[]) {
  const file = join(root, name)
  if (statSync(file).isFile() && compressible(file)) compressed.set(file, brotliCompressSync(readFileSync(file), { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }))
}
createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  let file = join(root, path)
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(root, 'index.html')
  const type = types[extname(file)] ?? 'application/octet-stream'
  let body = readFileSync(file)
  const headers: Record<string, string> = { 'content-type': type, 'cache-control': 'no-store' }
  if (isolated) Object.assign(headers, { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' })
  if (compressed.has(file) && (request.headers['accept-encoding'] ?? '').includes('br')) {
    body = compressed.get(file)!
    headers['content-encoding'] = 'br'
  }
  response.writeHead(200, headers).end(body)
}).listen(port, '127.0.0.1', () => console.log(`gate0 serve ready on ${port}`))
