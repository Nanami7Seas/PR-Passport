import assert from 'node:assert/strict'
import test from 'node:test'
import { type BrowserType, chromium, expect, type Page, webkit } from '@playwright/test'
import { preview } from 'vite'
import { analyze, materialize } from '../server/analyze.ts'
import { coverage, lookup, versions } from '../server/locks.ts'
import { parseTarget, pathFor, routeDetails, stats } from '../server/passport.ts'
import { publicSource } from '../server/source.ts'
import { inspect } from '../server/upstream.ts'
import type { ScanEvent } from '../web/scan.ts'

// Opt-in only. Let the browser enforce CORS and perform each network scan once.
// Replay the same public responses in Node without a second GitHub quota charge.
function record(page: Page) {
  const hosts = new Set(['api.github.com', 'raw.githubusercontent.com', 'registry.npmjs.org'])
  const replies = new Map<string, Promise<Response | undefined>>()
  page.context().on('response', (res) => {
    const url = new URL(res.url())
    if (res.request().method() !== 'GET' || !hosts.has(url.host)) return
    const status = res.status()
    const body = res.ok() || status === 403 ? res.body() : Promise.resolve(null)
    replies.set(
      url.href,
      body
        .then(
          (bytes) =>
            new Response(bytes && new Uint8Array(bytes), {
              status,
              headers: res.headers(),
            }),
        )
        .catch(() => undefined),
    )
  })
  const missing = new Set<string>()
  const replay: typeof fetch = async (input) => {
    const url = String(input)
    const reply = await replies.get(url)
    if (!reply) {
      missing.add(url)
      throw new Error('Not in the recording')
    }
    return reply.clone()
  }
  return { replay, missing, replies }
}

type Observed = Window & { scanEvents?: ScanEvent[] }

async function check(engine: BrowserType, site: string, input: string, author: string) {
  const target = parseTarget(input)
  assert.ok(target)
  const browser = await engine.launch()
  try {
    const page = await browser.newPage({ locale: 'en-US', reducedMotion: 'reduce' })
    const { replay, missing, replies } = record(page)
    // Observe the deployed worker's public messages without replacing its code or fetch.
    await page.addInitScript(() => {
      const events: ScanEvent[] = []
      ;(window as Observed).scanEvents = events
      window.Worker = class extends Worker {
        constructor(url: string | URL, options?: WorkerOptions) {
          super(url, options)
          this.addEventListener('message', (event) => events.push(event.data))
        }
      }
    })
    await page.goto(site)
    await page.getByRole('textbox', { name: /GitHub username/ }).fill(input)
    await page.getByRole('button', { name: 'Trace code' }).click()
    await page.locator('.results .document, .results .error').first().waitFor({ timeout: 100_000 })
    const events = await page.evaluate(() => (window as Observed).scanEvents ?? [])
    const last = events.at(-1)
    if (last?.type !== 'result') {
      const message = await page.locator('.results').textContent()
      throw new Error(
        [engine.name(), message, last?.type === 'error' && last.retryAt].filter(Boolean).join(' '),
      )
    }
    const report = last.report
    const issues = [...report.issues, ...report.pulls.flatMap((p) => p.issues)]
    assert.ok(
      !issues.includes('rate-limit') && !issues.includes('timeout'),
      [issues.join(', '), report.retryAt].join(' '),
    )
    assert.ok(events.some((event) => event.type === 'progress'))
    assert.ok(events.some((event) => event.type === 'budget'))
    assert.equal(report.path, pathFor(target))
    assert.equal(report.author, author)
    assert.ok(!report.cached && !report.previous)
    assert.ok(report.pulls.length && report.pulls.every((p) => p.state === 'merged' && p.author === author))
    assert.ok(
      report.routes.some((r) => r.locks.length),
      `No verified locks. Issues: ${issues.join(', ')}`,
    )
    for (const route of report.routes) {
      const { release, locks } = routeDetails(report, route)
      for (const lock of locks) {
        assert.equal(lock.integrity, release.integrity)
        assert.match(lock.sourceSha256 ?? '', /^[a-f0-9]{64}$/)
      }
    }
    if (target.kind === 'pr') {
      assert.ok(
        report.routes.some((r) => r.locks.some((l) => l.repo === 'vitejs/vite' && l.ref === 'v6.0.0')),
      )
    }
    const counts = stats(report)
    await expect(page.locator('.document h1')).toHaveText(`@${author}`)
    await expect(page.locator('.metrics b')).toHaveText(
      [counts.merged, counts.sources, counts.releases, counts.projects].map(String),
    )
    const source = publicSource(AbortSignal.timeout(20_000), versions, undefined, replay)
    const result = await analyze(target, source, inspect, () => {})
    assert.deepEqual([...missing], [])
    const expected = materialize(target, { ...result, checkedAt: report.checkedAt }, coverage, lookup)
    // Normalize optional undefined properties at the same JSON boundary as the Node API.
    assert.deepEqual(JSON.parse(JSON.stringify(report)), JSON.parse(JSON.stringify(expected)))
    const releases = report.routes.map((route) => routeDetails(report, route).release.version)
    const quota = events.findLast((event) => event.type === 'budget')
    console.log(engine.name(), report.path, author, counts, releases, `${replies.size} URLs replayed`, quota)
  } finally {
    await browser.close()
  }
}

test('static worker matches Node on live public PR and profile evidence', { timeout: 240_000 }, async (t) => {
  const server = await preview({
    mode: 'pages',
    preview: { host: '127.0.0.1', port: 4320, strictPort: true },
  })
  t.after(() => server.close())
  const site = server.resolvedUrls?.local[0]
  assert.ok(site)
  const catalog = await (await fetch(new URL('data/explore.json', site))).json()
  assert.deepEqual(catalog.coverage, coverage, 'Run pnpm build:pages after changing the lockfile index')
  await check(chromium, site, 'https://github.com/debug-js/debug/pull/876', 'CommanderRoot')
  await check(webkit, site, 'calvintwr', 'calvintwr')
})
