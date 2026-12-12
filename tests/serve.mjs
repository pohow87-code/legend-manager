import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'

const prefix = '/legend-manager/'
const r2Root = resolve('dist')
let root = r2Root
const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json',
  webmanifest: 'application/manifest+json', png: 'image/png' }
let updated = false

createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost')
  if (pathname === '/__test-r1' && request.method === 'POST' && process.env.R1_DIST_PATH) {
    root = resolve(process.env.R1_DIST_PATH)
    updated = false
    response.writeHead(204).end()
    return
  }
  if (pathname === '/__test-r2' && request.method === 'POST') {
    root = r2Root
    updated = false
    response.writeHead(204).end()
    return
  }
  if (pathname === '/__test-release' && request.method === 'POST') {
    updated = true
    response.writeHead(204).end()
    return
  }
  if (!pathname.startsWith(prefix)) { response.writeHead(404).end(); return }
  const file = resolve(root, pathname.slice(prefix.length) || 'index.html')
  if (!file.startsWith(root + sep)) { response.writeHead(404).end(); return }
  try {
    let content = await readFile(file)
    if (updated && file.endsWith(sep + 'index.html')) content = Buffer.from(content + '\n<!-- test release -->')
    if (updated && file.endsWith(sep + 'sw.js')) {
      const text = content.toString()
      content = Buffer.from(text.replace(/url:"index\.html",revision:"[^"]+"/, 'url:"index.html",revision:"test-release-2"') + '\n// Test release 2')
    }
    response.writeHead(200, { 'content-type': mime[file.split('.').at(-1)] ?? 'application/octet-stream',
      'cache-control': 'no-store' }).end(content)
  } catch {
    response.writeHead(404).end()
  }
}).listen(4173)
