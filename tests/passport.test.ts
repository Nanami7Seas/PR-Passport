import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyze, selectPulls } from '../server/analyze.ts'
import { DataError, type Source } from '../server/model.ts'
import { focusQuery, fromPath, parseTarget, pathFor, readFocus, stats } from '../server/passport.ts'
import { proof } from '../server/proof.ts'
import { examples } from '../server/service.ts'
import { card } from '../server/share.ts'
import { publicSource } from '../server/source.ts'

test('accepted GitHub inputs canonicalize and route round trips are stable', () => {
  const cases = {
    'Octo-Cat': '/u/octo-cat',
    '@Octocat': '/u/octocat',
    'https://github.com/octocat/?tab=overview': '/u/octocat',
    ' github.com/Me/project.js/pull/9/files#diff-123 ': '/pr/me/project.js/9',
    'https://github.com/A/b_-2/pull/123': '/pr/a/b_-2/123',
  }
  for (const [text, path] of Object.entries(cases)) {
    const target = parseTarget(text)
    assert.ok(target)
    assert.equal(pathFor(target), path)
    assert.deepEqual(fromPath(path), parseTarget(text.trim().toLowerCase()))
  }
})
test('ambiguous names, external URLs, credentials and unsupported resources fail before fetch', () => {
  for (const s of [
    '',
    'foo--bar',
    '-foo',
    'a'.repeat(40),
    'github.com/name/repo',
    'https://github.com@evil.example/user',
    'https://github.com/org/a%2Fb/pull/1',
    'https://github.com/org/a/pull/0',
    'https://github.com/org/../pull/5',
    'https://github.com/a/b/issues/2',
    'https://x:y@github.com/me',
    'https://github.com:8181/example',
    '//github.com/admin',
    'x\ny',
  ])
    assert.equal(parseTarget(s), undefined, s)
  for (const path of ['/u/@123', '/pr/foo/../1', '/pr/foo/bar/001', '/u/sky/extra', '/pr/foo/bar/bad'])
    assert.equal(fromPath(path), undefined)
})

test('bundled examples join independently to real release digests, source files and Vite lines', () => {
  for (const [number, author, pkg, version, line] of [
    [87, 'alexeyraspopov', 'picocolors', '1.1.1', 5768],
    [49, 'gtm-nayan', 'strip-ansi', '7.1.0', 6691],
    [58, 'llimllib', 'ansi-regex', '6.1.0', 3714],
    [926, 'calvintwr', 'debug', '4.3.7', 4242],
  ] as const) {
    const example = examples.find((r) => r.pulls[0].number === number)
    assert.ok(example)
    assert.equal(example.author, author)
    const routeIndex = example.routes.findIndex((r) => {
      const source = example.pulls[r.pull].packages[r.pkg]
      return source.name === pkg && source.releases[r.release].version === version
    })
    assert.notEqual(routeIndex, -1)
    const lockIndex = example.routes[routeIndex].locks.findIndex(
      (l) => l.repo === 'vitejs/vite' && l.ref === 'v6.0.0',
    )
    const evidence = proof(example, { routeIndex, lockIndex })
    assert.equal(evidence.lock?.line, line)
    assert.equal(evidence.lock?.integrity, evidence.release.integrity)
    assert.match(evidence.request.url, new RegExp(`/pull/${number}$`))
    assert.match(evidence.release.archiveMember, /^package\//)
    assert.equal(evidence.release.method, number === 87 ? 'tokens' : 'exact')
    assert.ok(stats(example).projects > 0)
  }
})
test('profile sampling prioritizes different projects and registry hints without inventing matches', async () => {
  const repos = ['acme/wiki', 'acme/wiki', 'a/repo', 'b/repo', 'c/repo', 'd/repo', 'org/library']
  const results = repos.map((repo, i) => ({
    number: i + 1,
    title: `item ${i}`,
    user: { login: 'Sky' },
    repository_url: `https://api.github.com/repos/${repo}`,
    pull_request: {},
  }))
  let search = ''
  const source: Source = {
    json: async <T>(url: string) => {
      search = url
      return (
        url.includes('search')
          ? { total_count: 270, items: results, incomplete_results: false }
          : { login: 'Sky' }
      ) as T
    },
    versions: (name) => (name === 'library' ? ['1.0.0'] : []),
    bytes: async () => {
      throw Error()
    },
  }
  const record = await analyze(
    { kind: 'user', login: 'sky' },
    source,
    async (_, repo, number) => {
      if (number === 3) throw new DataError('not-found')
      return {
        repo,
        number,
        issues: ['no-package'],
        author: number === 4 ? 'mismatch' : 'Sky',
        title: 'A PR',
        state: 'merged',
        packages: [],
      }
    },
    () => {},
  )
  assert.equal(new URL(search).searchParams.get('q'), 'is:public is:pr is:merged author:Sky')
  assert.equal(record.author, 'Sky')
  assert.equal(record.totalMerged, 270)
  assert.equal(record.recent?.length, 7)
  assert.deepEqual(
    record.pulls.map((p) => p.number),
    [7, 1, 5],
  )
  assert.deepEqual(record.issues, ['not-found', 'invalid'])
})
test('a link restores the same release and snapshot after reordering, and detects a removed record', () => {
  const report = structuredClone(examples[0])
  const chosen = { routeIndex: 0, lockIndex: 1 }
  const lock = report.routes[0].locks[1]
  const query = new URLSearchParams(focusQuery(report, chosen))
  assert.equal(readFocus(report, query).missing, false)
  report.routes[0].locks.reverse()
  const focus = readFocus(report, query)
  assert.equal(proof(report, focus).lock?.url, lock.url)
  assert.ok(card(report, query).includes(lock.repo))
  report.routes[0].locks.splice(focus.lockIndex, 1)
  assert.equal(readFocus(report, query).missing, true)
  assert.match(card(report, query), /Shared route unavailable/)
})
test('the selected immutable revision survives export and wide names stay inside the stub', () => {
  const report = structuredClone(examples[0])
  report.author = 'W'.repeat(39)
  const lockIndex = report.routes[0].locks.findIndex((l) => l.ref === 'HEAD')
  assert.notEqual(lockIndex, -1)
  const lock = report.routes[0].locks[lockIndex]
  const query = new URLSearchParams(focusQuery(report, { routeIndex: 0, lockIndex }))
  const markup = card(report, query)
  assert.ok(markup.includes(lock.sha.slice(0, 7)))
  assert.ok(!markup.includes(' HEAD'))
  const fontSize = Number(/font-size="(\d+)"[^>]*>@W{39}</.exec(markup)?.[1])
  assert.ok(fontSize > 0 && fontSize * 40 <= 518)
})
test('share card escapes XML and does not link external assets', () => {
  const report = structuredClone(examples[0])
  report.author = 'a<svg> & "user"'
  const markup = card(report)
  assert.ok(markup.includes('a&lt;svg&gt; &amp; &quot;user&quot;'))
  assert.doesNotMatch(markup, /<script|<image|href=/i)
})

test('a shared release without a lock never inherits a lock stamp from another route', () => {
  const report = structuredClone(examples.find((p) => p.routes.length > 1))
  assert.ok(report)
  report.routes[1].locks = []
  report.previous = true
  const query = new URLSearchParams(focusQuery(report, { routeIndex: 1, lockIndex: 0 }))
  const markup = card(report, query)
  assert.match(markup, /No verified lock/)
  assert.match(markup, /Prior scan/)
  const text = Array.from(markup.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g), (m) => m[1]).join('')
  assert.match(text, /NPM RELEASE/)
  assert.doesNotMatch(text, /LOCK VERIFIED/)
})
test('only GitHub API requests receive a credential and redirects cannot change origin', async (t) => {
  const calls: { host: string; headers: Headers }[] = []
  const source = publicSource(
    t.signal,
    () => [],
    'test-only',
    async (input, options) => {
      const host = new URL(String(input)).host
      calls.push({ host, headers: new Headers(options?.headers) })
      if (host === 'api.github.com') return Response.redirect('https://registry.npmjs.org/pkg')
      return Response.json({})
    },
  )
  await assert.rejects(source.json('https://api.github.com/repos/a/b/pulls/1'), { code: 'invalid' })
  await source.json('https://registry.npmjs.org/pkg')
  await source.json('https://raw.githubusercontent.com/a/b/main/package.json')
  for (const url of [
    'https://example.org',
    'http://api.github.com',
    'https://example.org@api.github.com/repos/',
    'https://api.github.com/user/emails',
  ]) {
    await assert.rejects(source.bytes(url), { code: 'invalid' })
  }
  assert.equal(calls.length, 3)
  assert.equal(calls[0].headers.get('authorization'), 'Bearer test-only')
  assert.equal(calls[0].headers.get('x-github-api-version'), '2022-11-28')
  assert.ok(calls.slice(1).every((c) => !c.headers.has('authorization')))
})
test('sampling looks past metadata-only titles and can revisit the same indexed library', () => {
  const pulls = [
    'docs: refresh API',
    'ci(lint): add a step',
    'Fix parsing',
    'Remove a branch',
    'fix: avoid empty values',
    'A change in a different repo',
  ].map((title, i) => ({ repo: i === 5 ? 'team/other' : 'team/lib', number: i + 1, title }))
  const source = { versions: (name: string) => (name === 'lib' ? ['1.0.0'] : []) }
  assert.deepEqual(
    selectPulls(pulls, source).map((p) => p.number),
    [3, 4, 5, 6, 1],
  )
  assert.deepEqual(
    pulls.map((p) => p.number),
    [1, 2, 3, 4, 5, 6],
  )
})
