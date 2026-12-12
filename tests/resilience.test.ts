import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { type TestContext, test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { analyze, type Inspector } from '../server/analyze.ts'
import { gunzip, readBytes } from '../server/bytes.ts'
import { type Contribution, DataError } from '../server/model.ts'
import { pathFor } from '../server/passport.ts'
import { service } from '../server/service.ts'
import { browserSource, publicSource } from '../server/source.ts'
import { store } from '../server/store.ts'
import { inspect } from '../server/upstream.ts'

const target = { kind: 'pr', repo: 'org/widget', number: 42 } as const
const sample = { kind: 'pr', repo: 'alexeyraspopov/picocolors', number: 87 } as const
const endpoint = 'https://api.github.com/users/sky'
const ignore = () => {}
const testSource = (signal: AbortSignal, request: typeof fetch) =>
  publicSource(signal, () => [], undefined, request)

function gate<T = void>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function openPull(number: number): Contribution {
  return {
    repo: target.repo,
    number,
    title: 'Edit',
    author: 'sky',
    state: 'open',
    packages: [],
    issues: ['unmerged'],
  }
}

async function cacheDir(t: TestContext) {
  const root = resolve(tmpdir())
  const dir = await mkdtemp(join(root, 'pr-passport-test-'))
  t.after(async () => {
    assert.equal(dirname(dir), root)
    await rm(dir, { recursive: true, force: true, maxRetries: 3 })
  })
  return dir
}

test('an interrupted refresh cannot trade a verified lock for an equally sized list of releases', async (t) => {
  const dir = await cacheDir(t)
  const key = pathFor(sample)
  const saved = structuredClone(await service({ dir }).cached(sample))
  assert.ok(saved)
  saved.checkedAt = new Date(Date.now() - 7 * 3_600_000).toISOString()
  await store(dir).put(key, saved)
  const partial = structuredClone(saved.pulls[0])
  partial.issues = ['network']
  // Simulate one successful publication check and a failed fetch of the locked version.
  partial.packages[0].releases.forEach((r, index) => {
    r.version = `1.1.2-test.${index}`
  })
  const app = service({ dir, inspector: async () => partial })
  const report = await app.scan(sample, t.signal, ignore, true)
  assert.equal(report.previous, true)
  assert.ok(report.issues.includes('network'))
  assert.equal(report.checkedAt, saved.checkedAt)
  assert.ok(report.routes.some((r) => r.locks.some((l) => l.repo === 'vitejs/vite' && l.ref === 'v6.0.0')))
  assert.deepEqual(await store(dir).get(key), saved)
})

test('a missing nested resource preserves earlier proof, a missing target reports the error', async (t) => {
  const dir = await cacheDir(t)
  const saved = structuredClone(await service({ dir }).cached(sample))
  assert.ok(saved)
  const copy = structuredClone(saved.pulls[0])
  copy.issues = ['not-found']
  copy.packages[0].releases = []
  const app = service({ dir, inspector: async () => copy })
  const report = await app.scan(sample, t.signal, ignore, true)
  assert.equal(report.previous, true)
  assert.equal(report.checkedAt, saved.checkedAt)
  assert.ok(report.issues.includes('not-found'))
  assert.ok(report.routes[0]?.locks.length)
  assert.deepEqual(await app.cached(sample), saved)
  const missing = service({
    dir,
    inspector: async () => {
      throw new DataError('not-found')
    },
  })
  await assert.rejects(missing.scan(sample, t.signal, ignore, true), { code: 'not-found' })
})

test('a busy instance serves prior evidence and refuses uncached work', { timeout: 5000 }, async (t) => {
  const dir = await cacheDir(t)
  const full = gate()
  const release = gate()
  let starts = 0
  const app = service({
    dir,
    inspector: async (_source, _repo, number) => {
      if (++starts === 6) full.resolve()
      assert.ok(starts <= 6)
      await release.promise
      return openPull(number)
    },
  })
  const pending = Array.from({ length: 6 }, (_, i) =>
    app.scan({ ...target, number: i + 1 }, t.signal, ignore),
  )
  try {
    await full.promise
    await assert.rejects(app.scan(target, t.signal, ignore), { code: 'rate-limit' })
    const report = await app.scan(sample, t.signal, ignore, true)
    assert.equal(report.previous, true)
    assert.ok(report.issues.includes('rate-limit'))
    assert.ok(report.routes.some((r) => r.locks.length))
    assert.equal(starts, 6)
  } finally {
    release.resolve()
    await Promise.all(pending)
  }
})

test('only rate limits pause further GitHub requests when Retry-After is absent', async (t) => {
  const denied = testSource(t.signal, async () =>
    Response.json({ message: 'Resource not accessible by integration' }, { status: 403 }),
  )
  await assert.rejects(denied.json(endpoint), { code: 'unavailable' })
  let requests = 0
  const source = testSource(t.signal, async () => {
    requests++
    return Response.json(
      { message: 'You have exceeded a secondary rate limit. Please wait a few minutes.' },
      { status: 403, headers: { 'x-ratelimit-remaining': '1900' } },
    )
  })
  const start = Date.now()
  await assert.rejects(source.json(endpoint), (error) => {
    assert.ok(error instanceof DataError && error.code === 'rate-limit' && error.retryAt)
    assert.ok(Date.parse(error.retryAt) >= start + 60_000)
    return true
  })
  await assert.rejects(source.json(endpoint), { code: 'rate-limit' })
  assert.equal(requests, 1)
})

test('a limit while fetching changed files preserves the merge and the GitHub reset time', async (t) => {
  const reset = Math.ceil(Date.now() / 1000) + 300
  const source = testSource(t.signal, async (url) => {
    if (String(url).endsWith('/pulls/42'))
      return Response.json({
        number: 42,
        title: 'Edit',
        user: { login: 'sky' },
        base: { repo: { full_name: target.repo, private: false } },
        state: 'closed',
        merged: true,
        merged_at: '2025-01-01T00:00:00Z',
        merge_commit_sha: 'a'.repeat(40),
        changed_files: 1,
      })
    return new Response(null, {
      status: 403,
      headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) },
    })
  })
  const report = await analyze(target, source, inspect, ignore)
  assert.equal(report.pulls[0].state, 'merged')
  assert.ok(report.issues.includes('rate-limit'))
  assert.equal(report.retryAt, new Date(reset * 1000).toISOString())
})

test('quota exhaustion is shared across scans, scoped to the API bucket and expires on reset', async (t) => {
  const budget: { core?: number } = {}
  let count = 0
  const start = () =>
    publicSource(
      t.signal,
      () => [],
      undefined,
      async () => {
        count++
        return count === 1
          ? Response.json(
              { login: 'sky' },
              {
                headers: {
                  'x-ratelimit-remaining': '0',
                  'x-ratelimit-reset': String(Math.ceil(Date.now() / 1000) + 500),
                },
              },
            )
          : Response.json({})
      },
      true,
      budget,
    )
  assert.deepEqual(await start().json(endpoint), { login: 'sky' })
  await assert.rejects(start().json(endpoint), { code: 'rate-limit' })
  assert.equal(count, 1)
  await start().json('https://api.github.com/search/issues')
  await start().json('https://registry.npmjs.org/debug')
  assert.equal(count, 3)
  budget.core = Date.now() - 1
  await start().json(endpoint)
  assert.equal(count, 4)
})

test('transient errors are retried once, with a hard stop after a second failure', async (t) => {
  let attempts = 0
  const source = testSource(t.signal, async () => {
    attempts++
    return attempts === 2 ? Response.json({ login: 'sky' }) : new Response(null, { status: 503 })
  })
  assert.deepEqual(await source.json(endpoint), { login: 'sky' })
  await assert.rejects(source.json(`${endpoint}2`), { code: 'network' })
  assert.equal(attempts, 4)
})

test('browser quota updates exclude search and registry headers and carry the core reset', async (t) => {
  const reports: [number, string | undefined][] = []
  const reset = Math.ceil(Date.now() / 1000) + 120
  const retryAt = new Date(reset * 1000).toISOString()
  let calls = 0
  const source = browserSource(
    t.signal,
    () => [],
    (remaining, at) => reports.push([remaining, at]),
    false,
    async () => {
      calls++
      return Response.json(
        {},
        {
          status: calls === 4 ? 403 : 200,
          headers: { 'x-ratelimit-remaining': String(4 - calls), 'x-ratelimit-reset': String(reset) },
        },
      )
    },
  )
  await source.json(endpoint)
  await source.json('https://api.github.com/search/issues')
  await source.json('https://registry.npmjs.org/debug')
  await assert.rejects(source.json(endpoint), { code: 'rate-limit', retryAt })
  await assert.rejects(source.json(endpoint), { code: 'rate-limit', retryAt })
  assert.equal(calls, 4)
  assert.deepEqual(reports, [
    [3, retryAt],
    [0, retryAt],
  ])
})

test('bounded reads cancel an oversized or stalled response without returning partial bytes', {
  timeout: 2000,
}, async () => {
  const tab = new AbortController()
  const pending = gate()
  let cancelled = 0
  const stream = () =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2, 3]))
      },
      pull() {
        pending.resolve()
      },
      cancel() {
        cancelled++
      },
    })
  const read = readBytes(stream(), 3, tab.signal)
  await pending.promise
  tab.abort()
  await assert.rejects(read, { name: 'AbortError' })
  await assert.rejects(readBytes(stream(), 2), { code: 'too-large' })
  assert.equal(cancelled, 2)
  await assert.rejects(gunzip(new Uint8Array([1, 2]), 20), { code: 'invalid' })
})

test('a syntactically valid but incomplete cache entry can be replaced by a new scan', async (t) => {
  const dir = await cacheDir(t)
  let starts = 0
  const app = service({
    dir,
    inspector: async () => {
      starts++
      return openPull(target.number)
    },
  })
  const original = await app.scan(target, t.signal, ignore)
  const files = await readdir(dir)
  assert.equal(files.length, 1)
  await writeFile(join(dir, files[0]), JSON.stringify({ checkedAt: original.checkedAt, pulls: [] }))
  const report = await app.scan(target, t.signal, ignore)
  assert.deepEqual(report.pulls, original.pulls)
  assert.deepEqual((await app.cached(target))?.pulls, original.pulls)
  assert.equal(starts, 2)
})

test('a shared scan continues after one tab disconnects', { timeout: 5000 }, async (t) => {
  const dir = await cacheDir(t)
  const started = gate<Parameters<Inspector>[3]>()
  const finish = gate()
  let starts = 0
  const app = service({
    dir,
    inspector: async (_source, repo, number, notify) => {
      starts++
      started.resolve(notify)
      await finish.promise
      notify('package', repo)
      return openPull(number)
    },
  })
  const tab = new AbortController()
  const first = new Set<string>()
  const second = new Set<string>()
  const cancelled = app.scan(target, tab.signal, (p) => first.add(p.stage))
  const progress = await started.promise
  const successful = app.scan(target, t.signal, (p) => second.add(p.stage))
  // Wait for both tabs to observe the same progress event before cancelling either one.
  while (!second.has('pull')) {
    t.signal.throwIfAborted()
    progress('pull', target.repo)
    await setImmediate()
  }
  tab.abort()
  await assert.rejects(cancelled, { name: 'AbortError' })
  finish.resolve()
  const report = await successful
  assert.equal(starts, 1)
  assert.ok(first.has('pull') && !first.has('package'))
  assert.ok(second.has('package'))
  assert.deepEqual(report.pulls, [openPull(target.number)])
  assert.deepEqual((await app.cached(target))?.pulls, report.pulls)
})

test('cancelling the last tab aborts the upstream request and permits an immediate retry', async (t) => {
  const dir = await cacheDir(t)
  const started = gate<AbortSignal>()
  let attempts = 0
  const app = service({
    dir,
    source: (signal) =>
      testSource(signal, async (_url, init) => {
        if (++attempts === 1) {
          const request = init?.signal
          assert.ok(request)
          started.resolve(request)
          await once(request, 'abort')
          throw request.reason
        }
        return Response.json({
          number: 42,
          title: 'Edit',
          user: { login: 'sky' },
          base: { repo: { full_name: target.repo, private: false } },
          state: 'open',
          merged: false,
        })
      }),
  })
  const tab = new AbortController()
  const promise = app.scan(target, tab.signal, ignore)
  const request = await started.promise
  tab.abort()
  await assert.rejects(promise, { name: 'AbortError' })
  assert.ok(request.aborted)
  assert.deepEqual(await readdir(dir), [])
  assert.deepEqual((await app.scan(target, t.signal, ignore)).pulls, [openPull(target.number)])
  assert.equal(attempts, 2)
})

test('the scan deadline interrupts an outstanding request and only reuses recent evidence', async (t) => {
  const dir = await cacheDir(t)
  const app = service({
    dir,
    deadlineMs: 1,
    source: (signal) =>
      testSource(signal, async (_url, init) => {
        const request = init?.signal
        assert.ok(request)
        await once(request, 'abort')
        throw request.reason
      }),
  })
  const saved = {
    author: 'sky',
    checkedAt: new Date(Date.now() - 86_400_000).toISOString(),
    pulls: [openPull(42)],
    issues: [],
  }
  await store(dir).put(pathFor(target), saved)
  const result = await app.scan(target, t.signal, ignore)
  assert.equal(result.previous, true)
  assert.ok(result.issues.includes('timeout'))
  assert.deepEqual(result.pulls, saved.pulls)
  await store(dir).put(pathFor(target), {
    ...saved,
    checkedAt: new Date(Date.now() - 31 * 86_400_000).toISOString(),
  })
  await assert.rejects(app.scan(target, t.signal, ignore), { code: 'timeout' })
})
