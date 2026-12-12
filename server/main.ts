import { readFile, stat } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { interrupted } from './analyze.ts'
import { coverage, snapshots } from './locks.ts'
import { DataError } from './model.ts'
import { type Event, fromPath, issueOf, pathFor, preview } from './passport.ts'
import { examples, service } from './service.ts'
import { loadSettings } from './settings.ts'
import { card, social, xmlEscape } from './share.ts'

const dev = process.argv.includes('--dev')
const settings = loadSettings()
const analyzer = service(settings)
const featured = examples.map(preview)
const server = createServer((req, res) => {
  void respond(req, res).catch((error) => {
    if (res.destroyed) return
    if (!res.headersSent)
      res.writeHead(error instanceof DataError ? 503 : 500, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ issue: issueOf(error) }))
    if (!(error instanceof DataError))
      console.error('Unable to serve request:', error instanceof Error ? error.name : 'unknown error')
  })
})
const vite = dev
  ? await (await import('vite')).createServer({
      server: { middlewareMode: true, ws: { server } },
      appType: 'custom',
    })
  : null
const built = dev ? '' : await readFile('dist/index.html', 'utf8')
const mime: Record<string, string> = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
}

async function respond(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url || '/', 'http://localhost')
  const path = url.pathname
  const abort = new AbortController()
  res.once('close', () => abort.abort())
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cache-Control', 'no-store')
  if (!dev)
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    )
  function send(status: number, type: string, body: string | Buffer) {
    res.writeHead(status, { 'Content-Type': type })
    res.end(body)
  }
  const json = (obj: unknown) => send(200, 'application/json; charset=utf-8', JSON.stringify(obj))
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', 'Method not allowed')
  if (path === '/healthz') return json({ ok: true, projects: coverage.projects })
  if (path === '/notices.txt') {
    const notices = await readFile('THIRD_PARTY_NOTICES.md', 'utf8')
    const license = await readFile('LICENSE', 'utf8')
    const licenses = dev ? '' : await readFile('dist/licenses.txt', 'utf8')
    return send(200, 'text/plain; charset=utf-8', `${license}\n${notices}\n${licenses}`)
  }
  if (path === '/api/explore') return json({ examples: featured, coverage, repository: settings.repository })
  if (path === '/api/coverage') return json({ coverage, snapshots })
  const endpoint = /^\/(?:api\/scan(\/.+)|card(\/.+)\.svg|image(\/.+)\.png)$/.exec(path)
  if (endpoint) {
    const target = fromPath(endpoint[1] || endpoint[2] || endpoint[3])
    if (!target) return send(400, 'application/json', '{"issue":"invalid"}')
    if (endpoint[1]) {
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' })
      res.flushHeaders()
      const write = (event: Event) => {
        if (!res.destroyed) res.write(`${JSON.stringify(event)}\n`)
      }
      try {
        const report = await analyzer.scan(
          target,
          abort.signal,
          (p) => write({ type: 'progress', progress: p }),
          url.searchParams.get('refresh') === '1',
        )
        write({ type: 'result', report })
      } catch (error) {
        write({
          type: 'error',
          issue: issueOf(error),
          retryAt: error instanceof DataError ? error.retryAt : undefined,
        })
      }
      res.end()
      return
    }
    const report = await analyzer.scan(target, abort.signal, () => {})
    if (!report.pulls.length && interrupted(report))
      return send(503, 'text/plain', 'Scan incomplete. Please retry later.')
    const image = endpoint[3] ? await social(report, url.searchParams) : card(report, url.searchParams)
    if (!interrupted(report))
      res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400')
    if (endpoint[3] && url.searchParams.has('download'))
      res.setHeader('Content-Disposition', 'attachment; filename="PR-Passport.png"')
    return send(200, endpoint[3] ? 'image/png' : 'image/svg+xml; charset=utf-8', image)
  }
  const target = fromPath(path)
  if (path === '/' || target) {
    let html = vite ? await vite.transformIndexHtml(path, await readFile('index.html', 'utf8')) : built
    const canonical = settings.origin + (target ? pathFor(target) : '/')
    const saved = target ? await analyzer.cached(target) : undefined
    const title = saved
      ? `@${saved.author} · PR Passport`
      : 'PR Passport · Trace your open source contributions'
    const share = new URLSearchParams()
    for (const key of ['via', 'to']) {
      const value = url.searchParams.get(key)
      if (value && /^[a-z\d@./:+_-]{1,512}$/i.test(value)) share.set(key, value)
    }
    const image = target
      ? `${settings.origin}/image${pathFor(target)}.png${share.size ? `?${share}` : ''}`
      : `${settings.origin}/cover.png`
    const meta = `<link rel="canonical" href="${xmlEscape(canonical)}" />
      <meta property="og:title" content="${xmlEscape(title)}" />
      <meta property="og:url" content="${xmlEscape(canonical + (target && share.size ? `?${share}` : ''))}" />
      <meta property="og:type" content="website" />
      <meta property="og:description" content="Explore the trail from GitHub pull request to npm release and downstream lockfile." />
      <meta property="og:image" content="${xmlEscape(image)}" />
      <meta property="og:image:width" content="${target ? 1200 : 1280}" /><meta property="og:image:height" content="${target ? 630 : 640}" />
      <meta name="twitter:card" content="summary_large_image" />`
    html = html
      .replace('<!--metadata-->', () => meta)
      .replace(/<title>[^<]*<\/title>/, () => `<title>${xmlEscape(title)}</title>`)
    return send(200, 'text/html; charset=utf-8', html)
  }
  const missing = () =>
    send(404, 'text/plain; charset=utf-8', 'Unknown route. Return to / to explore PR Passport.')
  if (vite) return vite.middlewares(req, res, missing)
  const type = mime[extname(path)]
  if (!type || !/^\/(?:(?:assets|marks)\/)?[a-zA-Z0-9_.-]+$/.test(path)) return missing()
  const file = join('dist', path)
  if (!(await stat(file).catch(() => null))?.isFile()) return missing()
  res.setHeader(
    'Cache-Control',
    path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
  )
  return send(200, type, await readFile(file))
}

server.listen(settings.port, settings.host, () => console.log(`PR Passport ready at ${settings.origin}`))
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close()
    void vite?.close()
  })
}
