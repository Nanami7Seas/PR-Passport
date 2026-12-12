import assert from 'node:assert/strict'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import { verifyProof } from '../scripts/verify-proof.ts'
import { materialize } from '../server/analyze.ts'
import { publishedFiles } from '../server/artifact.ts'
import { retainedLine } from '../server/changes.ts'
import { DataError, type Source } from '../server/model.ts'
import { lockAt, proof } from '../server/proof.ts'
import { browserSource, publicSource } from '../server/source.ts'
import { inspect } from '../server/upstream.ts'

import { sri, tgz } from './archive.ts'

const repo = 'org/project'
const name = '@org/light'
const directory = 'packages/light'
const filename = `${directory}/src/index.js`
const api = `https://api.github.com/repos/${repo}`
const raw = `https://raw.githubusercontent.com/${repo}/`
const registry = 'https://registry.npmjs.org/'
const before = 'export const light = false;\n'
const after = 'export const light = true;\n'
const parent = '1'.repeat(40)
const merge = '2'.repeat(40)
const head = '3'.repeat(40)
const blob = 'b300f3762aaf1001731c48bf66e52308b3afaf60' // git hash-object --stdin, after

function scenario() {
  const pull = {
    number: 7,
    title: 'Enable light',
    user: { login: 'sky' },
    base: { repo: { full_name: repo, private: false } },
    state: 'closed',
    merged: true,
    merged_at: '2025-01-01T00:00:00Z',
    merge_commit_sha: merge,
    changed_files: 1,
  }
  const file = { filename, sha: blob, status: 'modified', patch: `@@ -1 +1 @@\n-${before}+${after}` }
  const files = [file]
  const commit = { sha: merge, parents: [{ sha: parent }], files: [{ ...file }] }
  const time: Record<string, string> = {}
  const versions: Record<string, unknown> = {}
  const requests: string[] = []
  const responses = new Map<string, unknown>([
    [`${api}/pulls/7`, pull],
    [`${api}/pulls/7/files?per_page=100`, files],
    [`${api}/commits/${merge}?per_page=100`, commit],
    [`${raw + merge}/${directory}/package.json`, { name, version: '0.9.0' }],
    [`${raw + merge}/package.json`, { name: 'root' }],
    [`${raw + parent}/${filename}`, Buffer.from(before)],
    [`${raw + merge}/${filename}`, Buffer.from(after)],
    [`${registry}@org%2flight`, { name, versions, time }],
  ])
  const fetch = (url: string) => {
    requests.push(url)
    const value = responses.get(url)
    if (value instanceof Error) throw value
    if (value === undefined) throw new DataError('not-found')
    return value
  }
  const source: Source = {
    versions: () => [],
    async json<T>(url: string) {
      return fetch(url) as T
    },
    async bytes(url: string) {
      return fetch(url) as Buffer
    },
  }
  function publish(version = '1.0.0', gitHead = head, code = after, packed = code) {
    const tarball = `${registry + name}/-/light-${version}.tgz`
    const archive = tgz([
      ['package/package.json', JSON.stringify({ name, version })],
      ['package/src/index.js', packed],
    ])
    const dist = { tarball, integrity: sri(archive) }
    const repository = { url: 'git+https://github.com/org/project.git', directory }
    const entry = { name, version, gitHead, repository, dist }
    versions[version] = entry
    time[version] = '2025-02-01T12:00:00.000Z'
    const comparison = {
      status: 'ahead',
      base_commit: { sha: merge },
      merge_base_commit: { sha: merge },
      behind_by: 0,
      ahead_by: 2,
    }
    const compareUrl = `${api}/compare/${merge}...${gitHead}?per_page=1`
    responses.set(compareUrl, comparison)
    responses.set(`${raw + gitHead}/${directory}/package.json`, { name, version: '0.9.0' })
    responses.set(`${raw + gitHead}/${filename}`, Buffer.from(code))
    responses.set(tarball, archive)
    return { entry, comparison, compareUrl, tarball, dist }
  }
  const events: string[] = []
  const run = () => inspect(source, repo, 7, (stage) => events.push(stage))
  return { pull, files, commit, time, source, responses, requests, publish, events, run }
}

test('a squash commit reaches a scoped npm workspace with matching artifact bytes', async () => {
  const s = scenario()
  const { dist } = s.publish()
  const result = await s.run()
  assert.equal(result.author, 'sky')
  assert.equal(result.mergeSha, merge)
  assert.deepEqual(result.packages, [
    {
      name,
      directory,
      file: filename,
      mergeBlob: blob,
      releases: [
        {
          version: '1.0.0',
          publishedAt: s.time['1.0.0'],
          gitHead: head,
          ...dist,
          fileBlob: blob,
          method: 'exact',
          line: 1,
        },
      ],
    },
  ])
  assert.deepEqual(result.issues, [])
  assert.deepEqual(s.events, ['pull', 'package', 'release', 'artifact'])
  assert(!s.requests.includes(`${raw + merge}/package.json`))
})

test('a two-parent merge published at the merge SHA needs no comparison', async () => {
  const s = scenario()
  s.commit.parents.push({ sha: 'a'.repeat(40) })
  const { compareUrl } = s.publish('1.0.0', merge)
  assert.equal((await s.run()).packages[0].releases[0].gitHead, merge)
  assert(!s.requests.includes(compareUrl))
})

test('a browser scan prepares only the scoped package and verifies the same files as Node', async (t) => {
  const s = scenario()
  s.publish()
  const calls: RequestInit[] = []
  const request: typeof fetch = async (url, options) => {
    calls.push(options ?? {})
    const data = s.responses.get(String(url))
    if (data === undefined) return new Response(null, { status: 404 })
    if (data instanceof Uint8Array) return new Response(new Uint8Array(data))
    return Response.json(data)
  }
  const run = (source: Source) => inspect(source, repo, 7, () => {})
  const expected = await run(publicSource(t.signal, () => [], undefined, request))
  assert.equal(expected.packages[0].releases[0].fileBlob, blob)
  calls.length = 0
  const prepared: string[] = []
  const source = browserSource(
    t.signal,
    (pkg) => {
      assert.deepEqual(prepared, [pkg])
      return []
    },
    () => {},
    false,
    request,
  )
  source.prepare = async (pkg) => {
    prepared.push(pkg)
  }
  assert.deepEqual(await run(source), expected)
  assert.deepEqual(prepared, [name])
  assert.ok(calls.length > 0)
  for (const call of calls) {
    const headers = new Headers(call.headers)
    assert.equal(headers.has('authorization'), false)
    assert.equal(headers.has('user-agent'), false)
    assert.equal(call.credentials, 'omit')
    assert.equal(call.redirect, 'manual')
    assert.equal(call.referrerPolicy, 'no-referrer')
  }
  source.prepare = async () => {
    throw new DataError('invalid')
  }
  const unavailable = await run(source)
  assert.deepEqual(unavailable.packages[0].releases, [])
  assert.ok(unavailable.issues.includes('invalid'))
})

test('a rebase tip proves only the matching subset of PR files', async () => {
  const s = scenario()
  s.pull.changed_files++
  s.files.push({ ...s.files[0], filename: 'packages/other/index.js' })
  s.publish()
  const result = await s.run()
  assert.deepEqual(result.issues, ['limited'])
  assert.deepEqual(
    result.packages.map((pkg) => pkg.file),
    [filename],
  )
  assert.equal(result.packages[0].releases.length, 1)
})

test('the representative file comes from the archive, even if an earlier file was omitted', async () => {
  const s = scenario()
  const omitted = { ...s.files[0], filename: 'packages/light/private.js', sha: 'e'.repeat(40) }
  s.files.unshift(omitted)
  s.commit.files.unshift(omitted)
  s.pull.changed_files++
  s.publish()
  const result = await s.run()
  assert.equal(result.packages[0].file, filename)
  assert.equal(result.packages[0].mergeBlob, blob)
  assert.equal(result.packages[0].releases.length, 1)
})

test('a later mismatch does not erase an interrupted file check in the same archive', async () => {
  const s = scenario()
  const second = { ...s.files[0], filename: 'packages/light/src/other.js' }
  s.files.push(second)
  s.commit.files.push(second)
  s.pull.changed_files++
  const { dist, tarball } = s.publish()
  const archive = tgz([
    ['package/package.json', JSON.stringify({ name, version: '1.0.0' })],
    ['package/src/index.js', after],
    ['package/src/other.js', before],
  ])
  dist.integrity = sri(archive)
  s.responses.set(tarball, archive)
  s.responses.set(`${raw + head}/${filename}`, new DataError('network'))
  s.responses.set(`${raw + head}/${second.filename}`, Buffer.from(after))
  const result = await s.run()
  assert.deepEqual(result.issues, ['network'])
  assert.deepEqual(result.packages[0].releases, [])
})

test('proof replay targets the named workspace even if other manifests become available', async () => {
  const s = scenario()
  for (const workspace of ['first', 'second']) {
    const file = { ...s.files[0], filename: `${workspace}/src/index.js` }
    s.files.unshift(file)
    s.commit.files.unshift(file)
    s.pull.changed_files++
    s.responses.set(`${raw + merge}/${workspace}/package.json`, { name: workspace })
  }
  s.publish()
  const result = await inspect(s.source, repo, 7, () => {}, {
    name,
    version: '1.0.0',
    archiveMember: 'package/src/index.js',
  })
  assert.deepEqual(
    result.packages.map((p) => p.name),
    [name],
  )
  assert.equal(result.packages[0].releases[0].version, '1.0.0')
})

test('a deletion at end of file does not link to a line that no longer exists', async () => {
  const s = scenario()
  s.responses.set(`${raw + parent}/${filename}`, Buffer.from(`${after}legacy();\n`))
  s.files[0].patch = `@@ -1,2 +1 @@\n ${after}-legacy();`
  s.commit.files[0].patch = s.files[0].patch
  s.publish()
  const result = await s.run()
  assert.equal(result.packages[0].releases[0].line, undefined)
})

test('an open or closed unmerged PR can have a temporary merge SHA', async () => {
  for (const state of ['open', 'closed']) {
    const s = scenario()
    s.pull.state = state
    s.pull.merged = false
    const result = await s.run()
    assert.equal(result.state, state)
    assert.equal(result.mergeSha, undefined)
    assert.deepEqual(result.issues, ['unmerged'])
    assert.equal(s.requests.length, 1)
  }
})

test('private responses and a missing author cannot supply public evidence', async () => {
  const s = scenario()
  s.pull.base.repo.private = true
  await assert.rejects(s.run(), { code: 'not-found' })
  s.pull.base.repo.private = false
  s.pull.user.login = 'ghost'
  await assert.rejects(s.run(), { code: 'invalid' })
})

test('documentation and tests do not establish a shipped source path', async () => {
  const s = scenario()
  s.files[0].filename = 'README.md'
  s.files.push({ ...s.files[0], filename: 'test/index.js' }, { ...s.files[0], filename: 'src/main.test.ts' })
  const result = await s.run()
  assert.deepEqual(result.packages, [])
  assert.deepEqual(result.issues, ['no-source'])
})

test('a different merge patch or different post-merge blob defeats attribution', async () => {
  for (const change of [{ patch: '@@ -1 +1 @@\n-other\n+other' }, { sha: 'f'.repeat(40) }]) {
    const s = scenario()
    Object.assign(s.commit.files[0], change)
    assert.deepEqual((await s.run()).issues, ['mismatch'])
  }
})

test('a private child package stops the search before the publishable root', async () => {
  const s = scenario()
  s.responses.set(`${raw + merge}/${directory}/package.json`, { private: true, name })
  const result = await s.run()
  assert.deepEqual(result.packages, [])
  assert.deepEqual(result.issues, ['no-package'])
  assert(!s.requests.includes(`${raw + merge}/package.json`))
})

test('a new nested workspace at publication changes the package boundary', async () => {
  const s = scenario()
  s.publish()
  s.responses.set(`${raw + head}/${directory}/src/package.json`, { name: 'some-other-library' })
  assert.deepEqual((await s.run()).issues, ['unrelated'])
})

test('an older npm version, an unpublished change and a tag alone do not count', async () => {
  const s = scenario()
  s.publish('0.9.0')
  s.time['0.9.0'] = '2024-12-31T23:59:59.999Z'
  assert.deepEqual((await s.run()).issues, ['no-release'])
  const { entry } = s.publish()
  entry.gitHead = ''
  const result = await s.run()
  assert.deepEqual(result.issues, ['no-head'])
  assert.deepEqual(result.packages[0].releases, [])
  assert.deepEqual(result.packages[0].candidates, ['1.0.0'])
})

test('missing or invalid publication times leave the release unverified', async () => {
  for (const value of ['', '2025-02-30T00:00:00Z']) {
    const s = scenario()
    s.publish()
    s.time['1.0.0'] = value
    const result = await s.run()
    assert.deepEqual(result.packages[0].releases, [])
    assert.deepEqual(result.issues, ['invalid'])
  }
})

test('a missing source repository is an evidence gap even when a gitHead was published', async () => {
  const s = scenario()
  const { entry } = s.publish()
  Reflect.deleteProperty(entry, 'repository')
  const result = await s.run()
  assert.deepEqual(result.issues, ['no-repository'])
  assert.deepEqual(result.packages[0].releases, [])
  assert.deepEqual(result.packages[0].candidates, ['1.0.0'])
})

test('an unrelated repository is excluded even if the registry omits gitHead', async () => {
  const s = scenario()
  const { entry } = s.publish()
  entry.gitHead = ''
  entry.repository.url = 'git+https://github.com/another/project.git'
  const result = await s.run()
  assert.deepEqual(result.issues, ['unrelated'])
  assert(!result.packages[0].candidates)
})

test('same file contents without Git ancestry or repository identity are excluded', async () => {
  for (const mode of ['base', 'status', 'repository', 'directory']) {
    const s = scenario()
    const { comparison, entry } = s.publish()
    if (mode === 'base') comparison.merge_base_commit.sha = parent
    if (mode === 'status') comparison.status = 'diverged'
    if (mode === 'repository') entry.repository.url = 'https://github.com/org/project-copy'
    if (mode === 'directory') entry.repository.directory = 'packages/dark'
    const result = await s.run()
    assert.deepEqual(result.issues, ['unrelated'])
    assert.deepEqual(result.packages[0].releases, [])
    assert(!result.packages[0].candidates)
  }
})

test('a direct revert and a revert surrounded by unrelated edits are excluded', async () => {
  for (const code of [before, `// unrelated\n${before}void 1;\n`]) {
    const s = scenario()
    s.publish('1.0.0', head, code)
    const result = await s.run()
    assert.deepEqual(result.issues, ['reverted'])
    assert.deepEqual(result.packages[0].releases, [])
    assert(!result.packages[0].candidates)
  }
})

test('a formatting pass preserves complete JavaScript statements at their new lines', async () => {
  const s = scenario()
  s.publish('1.0.0', head, '// public\nvoid 2;\nexport const light=true;\n')
  const result = await s.run()
  assert.deepEqual(result.issues, [])
  const release = result.packages[0].releases[0]
  assert.equal(release.method, 'tokens')
  assert.equal(release.line, 3)
})

test('strings, comments, partial statements and automatic semicolons cannot spoof changes', () => {
  const prior = Buffer.from('function say(){ return "old"; }\n')
  const merged = Buffer.from('function say(){ return "a b"; }\n')
  for (const other of [
    'function say(){ return "ab"; }',
    '/* function say(){ return "a b"; } */',
    'function say(){ return\n"a b"; }',
    'function say(){ return "a b"; throw Error(); }',
    'function nested(){ function say(){ return "a b"; }}',
  ])
    assert.throws(() => retainedLine(prior, merged, Buffer.from(other)), { code: 'mismatch' })
})

test('a repeated or displaced statement is ambiguous when adjacent statements survive', () => {
  const prior = Buffer.from('setup(); cleanup();')
  const merged = Buffer.from('setup(); log(); cleanup();')
  for (const code of [
    'log(); setup(); cleanup();',
    'setup(); cleanup(); log();',
    'setup(); log(); cleanup(); log();',
  ])
    assert.throws(() => retainedLine(prior, merged, Buffer.from(code)), { code: 'mismatch' })
  assert.equal(retainedLine(prior, merged, Buffer.from('start();\nsetup();\nlog();\ncleanup();')), 3)
})

test('repeated insertion sites cannot transfer attribution to a different section', () => {
  const prior = Buffer.from('prod(); setup(); cleanup(); dev(); setup(); cleanup();')
  const merged = Buffer.from('prod(); setup(); register(); cleanup(); dev(); setup(); cleanup();')
  const published = Buffer.from('prod(); setup(); cleanup(); dev(); setup(); register(); cleanup();')
  assert.throws(() => retainedLine(prior, merged, published), { code: 'mismatch' })
})

test('a newly introduced lookalike does not hide a restored insertion site', () => {
  const prior = Buffer.from('prod(); setup(); cleanup();')
  const merged = Buffer.from('prod(); setup(); register(); cleanup();')
  const published = Buffer.from('prod(); setup(); cleanup(); dev(); setup(); register(); cleanup();')
  assert.throws(() => retainedLine(prior, merged, published), { code: 'mismatch' })
})

test('an insertion at the beginning cannot move between repeated calls', () => {
  const prior = Buffer.from('setup(); work(); setup();')
  const merged = Buffer.from('log(); setup(); work(); setup();')
  const published = Buffer.from('setup(); work(); log(); setup();')
  assert.throws(() => retainedLine(prior, merged, published), { code: 'mismatch' })
})

test('the full changed statement span must survive, including intervening statements', () => {
  const prior = Buffer.from('const a=1; work(); const b=2;')
  const merged = Buffer.from('const a=2; work(); const b=3;')
  for (const code of ['const a=2; work(); const b=2;', 'const a=2; other(); const b=3;'])
    assert.throws(() => retainedLine(prior, merged, Buffer.from(code)), { code: 'mismatch' })
})

test('a later edit inside a neighboring function preserves the preceding contribution', () => {
  const prior = Buffer.from('let enabled = false;\nfunction next(argument){return argument;}')
  const merged = Buffer.from('let enabled = true;\nfunction next(argument){return argument;}')
  const publication = Buffer.from('let enabled=true;\nfunction next(argument){return argument+1;}')
  assert.equal(retainedLine(prior, merged, publication), 1)
})

test('token comparison is bounded for very large files and dense generated code', () => {
  for (const content of [' '.repeat(192 * 1024 + 1), ';'.repeat(32769)]) {
    assert.throws(() => retainedLine(Buffer.from(before), Buffer.from(after), Buffer.from(content)), {
      code: 'too-large',
    })
  }
})

test('ranges and malformed versions cannot become published version evidence', async () => {
  for (const label of ['^1.2.3', '1.2.3-beta..1', '1.2.3-01']) {
    const s = scenario()
    const { tarball } = s.publish(label)
    const result = await s.run()
    assert.deepEqual(result.packages[0].releases, [])
    assert.deepEqual(result.issues, ['invalid'])
    assert(!s.requests.includes(tarball))
  }
})

test('a wrong digest, unexpected tarball URL and different packed source never count', async () => {
  for (const mode of ['digest', 'url', 'source']) {
    const s = scenario()
    const { dist } = s.publish('1.0.0', head, after, mode === 'source' ? before : after)
    if (mode === 'digest') dist.integrity = sri(Buffer.from('other bytes'))
    if (mode === 'url') dist.tarball = 'https://example.org/other.tgz'
    const result = await s.run()
    assert.deepEqual(result.packages[0].releases, [])
    assert.deepEqual(result.issues, [mode === 'url' ? 'invalid' : 'mismatch'])
    assert(!s.requests.some((url) => url.includes('example.org')))
  }
})

test('a transformed build without the changed source stays a candidate', async () => {
  const s = scenario()
  const { dist, tarball } = s.publish()
  const archive = tgz([
    ['package/package.json', JSON.stringify({ name, version: '1.0.0' })],
    ['package/dist/index.js', after],
  ])
  s.responses.set(tarball, archive)
  dist.integrity = sri(archive)
  const result = await s.run()
  assert.deepEqual(result.issues, ['unpacked'])
  assert.deepEqual(result.packages[0].candidates, ['1.0.0'])
  assert.deepEqual(result.packages[0].releases, [])
})

test('failure during a later comparison keeps earlier successes and stops at rate limits', async () => {
  for (const code of ['rate-limit', 'timeout'] as const) {
    const s = scenario()
    s.publish()
    const second = s.publish('1.1.0', '4'.repeat(40))
    const third = s.publish('1.2.0', '5'.repeat(40))
    const retryAt = code === 'rate-limit' ? '2025-05-12T19:00:00.000Z' : undefined
    s.responses.set(second.compareUrl, new DataError(code, retryAt))
    const result = await s.run()
    assert.deepEqual(
      result.packages[0].releases.map((r) => r.version),
      ['1.0.0'],
    )
    assert.deepEqual(result.packages[0].candidates, ['1.1.0'])
    assert.deepEqual(result.issues, [code])
    assert.equal(result.retryAt, retryAt)
    assert(!s.requests.includes(third.tarball))
  }
})

test('user cancellation propagates intact instead of creating evidence', async () => {
  const s = scenario()
  const { compareUrl } = s.publish()
  s.responses.set(compareUrl, new DOMException('Cancelled', 'AbortError'))
  await assert.rejects(s.run(), { name: 'AbortError' })
})

test('a four-version budget visits the most widely indexed release first', async () => {
  const s = scenario()
  for (let i = 1; i <= 6; i++) s.publish(`${i}.0.0`, String(i + 2).repeat(40))
  s.source.versions = () => ['6.0.0', '5.0.0', '4.0.0', '3.0.0', '2.0.0']
  const result = await s.run()
  assert.deepEqual(
    result.packages[0].releases.map((r) => r.version),
    ['6.0.0', '5.0.0', '4.0.0', '3.0.0'],
  )
  assert.deepEqual(result.issues, ['limited'])
  assert.equal(s.requests.filter((url) => url.includes('/compare/')).length, 4)
})

test('old PRs keep a slot for the earliest stable indexed release after merge', async () => {
  const s = scenario()
  for (let i = 1; i <= 6; i++) {
    const v = `${String(i)}.0.0`
    s.publish(v, String(i + 2).repeat(40))
    s.time[v] = `2025-0${i}-02T00:00:00Z`
  }
  s.source.versions = () => ['6.0.0', '5.0.0', '4.0.0', '3.0.0', '2.0.0']
  const result = await s.run()
  assert.deepEqual(
    result.packages[0].releases.map((r) => r.version),
    ['6.0.0', '5.0.0', '4.0.0', '2.0.0'],
  )
  assert.equal(s.requests.filter((url) => url.includes('/compare/')).length, 4)
})

test('a reverted replacement cannot be credited to matching statements in a different context', () => {
  const code = (s: string) =>
    Buffer.from(
      s
        .split(' ')
        .map((word) => `${word}();`)
        .join('\n'),
    )
  const before = code('prod setup disable stop cleanup dev setup nop cleanup')
  const merged = code('prod setup register cleanup dev setup nop cleanup')
  const published = code('prod setup disable trace stop cleanup dev setup register cleanup')
  assert.throws(() => retainedLine(before, merged, published), DataError)
})

test('the archive reader rejects duplicate, non-regular, unsafe and mislabeled entries', async () => {
  const manifest: [string, string] = ['package/package.json', JSON.stringify({ name, version: '1.0.0' })]
  const linked = tgz([manifest, ['package/link', '', '2']])
  await assert.rejects(publishedFiles(linked, name, '1.0.0', sri(linked)), { code: 'unsupported-archive' })
  for (const data of [
    tgz([manifest, manifest]),
    tgz([manifest, ['package/../other', '']]),
    tgz([['package/package.json', JSON.stringify({ name, version: '2.0.0' })]]),
  ])
    await assert.rejects(publishedFiles(data, name, '1.0.0', sri(data)), DataError)
  const oversized = gzipSync(Buffer.alloc(16 * 1024 * 1024 + 1))
  await assert.rejects(publishedFiles(oversized, name, '1.0.0', sri(oversized)), { code: 'too-large' })
})

test('a proof can be replayed after ranking changes and rejects edited source, lock and archive claims', async (t) => {
  const s = scenario()
  const { dist } = s.publish()
  const snapshot = {
    repo: 'someone/app',
    ref: 'HEAD',
    sha: 'e'.repeat(40),
    path: 'package-lock.json',
    committedAt: '2025-03-12T15:29:00Z',
    sha256: 'f'.repeat(64),
    records: 1,
    url: `https://github.com/someone/app/blob/${'e'.repeat(40)}/package-lock.json`,
  }
  const pin = { name, version: '1.0.0', integrity: dist.integrity, line: 42, endLine: 45 }
  const load = async () => ({ snapshot, pins: [pin] })
  const pull = await s.run()
  const report = materialize(
    { kind: 'pr', repo, number: 7 },
    { author: 'sky', checkedAt: snapshot.committedAt, pulls: [pull], issues: [] },
    { updatedAt: snapshot.committedAt, packages: 1, projects: 1, snapshots: 1, records: 1 },
    () => [lockAt(snapshot, pin)],
  )
  const exportFile = JSON.parse(JSON.stringify(proof(report, { routeIndex: 0, lockIndex: 0 })))
  for (let n = 2; n <= 6; n++) s.publish(`${n}.0.0`)
  s.source.versions = () => ['6.0.0', '5.0.0', '4.0.0', '3.0.0']
  s.requests.length = 0
  const replay = (data: unknown) => verifyProof(data, s.source, t.signal, load)
  assert.equal((await replay(exportFile)).lock?.line, 42)
  assert.deepEqual(
    s.requests.filter((url) => url.endsWith('.tgz')),
    [dist.tarball],
  )
  assert.equal((await replay({ ...exportFile, lock: null })).lock, null)
  for (const section of ['request', 'release', 'lock']) {
    const edited = structuredClone(exportFile)
    if (section === 'request') edited.request.mergeSha = parent
    if (section === 'release') edited.release.tarball = 'https://example.org/untrusted'
    if (section === 'lock') edited.lock.line++
    await assert.rejects(replay(edited), { code: 'mismatch' })
    assert.ok(!s.requests.some((url) => url.includes('example.org')))
  }
  pin.integrity = sri(Buffer.from('another tarball'))
  await assert.rejects(replay(exportFile), { code: 'mismatch' })
  s.requests.length = 0
  for (const lock of [
    { ...exportFile.lock, path: '../package-lock.json' },
    { ...exportFile.lock, sha: 'main' },
  ]) {
    await assert.rejects(replay({ ...exportFile, lock }))
  }
  assert.equal(s.requests.length, 0)
})
