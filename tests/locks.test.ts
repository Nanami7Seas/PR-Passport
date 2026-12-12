import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { gunzipSync, gzipSync } from 'node:zlib'
import { build, downloadPin, readLock, restoreScan, retryGit, validateSource } from '../scripts/index.ts'
import { materialize } from '../server/analyze.ts'
import { coverage, type LockIndex, lookup, snapshots, versions } from '../server/locks.ts'
import { fromPath, type RecordSet, stats } from '../server/passport.ts'
import { exactVersion, isDigest, isPackageName, tarballUrl } from '../server/registry.ts'
import { publicSource } from '../server/source.ts'

const pnpm = 'pnpm-lock.yaml'
const npm = 'package-lock.json'
const pico = 'sha512-xceH2snhtb5M9liqDsmEw56le376mTZkEX/jEb/RxNFyegNul7eNslCXP9FDj/Lcu0X8KEyMceP2ntpaHrDEVA=='
const other = `sha512-${Buffer.alloc(64, 3).toString('base64')}`

test('an API audit uses immutable commit and raw content URLs and checks the timestamp', async (t) => {
  const pin = { ...snapshots[0], url: 'https://example.org/ignored' }
  const calls: [string, string | null][] = []
  const commit = { sha: pin.sha, committer: { date: pin.committedAt } }
  const api = publicSource(
    t.signal,
    () => [],
    undefined,
    async (url, options) => {
      calls.push([String(url), new Headers(options?.headers).get('accept')])
      return String(url).includes('/contents/') ? new Response('bytes\r\n') : Response.json(commit)
    },
  )
  assert.equal((await downloadPin(pin, api)).bytes.toString(), 'bytes\r\n')
  const base = `https://api.github.com/repos/${pin.repo}`
  assert.deepEqual(calls, [
    [`${base}/git/commits/${pin.sha}`, 'application/vnd.github+json'],
    [`${base}/contents/${pin.path}?ref=${pin.sha}`, 'application/vnd.github.raw+json'],
  ])
  await assert.rejects(downloadPin({ ...pin, committedAt: '2010-01-01T00:00:00.000Z' }, api), /timestamp/)
  await assert.rejects(downloadPin({ ...pin, sha: 'a'.repeat(40) }, api), /resolve commit/)
  await assert.rejects(downloadPin({ ...pin, path: '../package-lock.json' }, api), /Invalid lockfile/)
  assert.equal(calls.length, 4)
})

test('a temporary Git transport failure gets exactly one independent retry', async () => {
  const signal = new AbortController().signal
  const failure = Object.assign(new Error(), { cmd: 'git clone', stderr: 'HTTP 502' })
  let calls = 0
  const task = async () => {
    if (++calls === 1) throw failure
    return 'verified'
  }
  assert.equal(await retryGit(task, signal), 'verified')
  assert.equal(calls, 2)
  calls = 0
  await assert.rejects(
    retryGit(async () => {
      calls++
      throw failure
    }, signal),
    failure,
  )
  assert.equal(calls, 2)
})

test('Git refusals, local failures and cancellation do not trigger extra requests', async () => {
  const controller = new AbortController()
  for (const failure of [
    Object.assign(new Error(), { cmd: 'git clone', stderr: 'HTTP 429' }),
    Object.assign(new Error(), { cmd: 'git clone', stderr: 'repository not found' }),
    new Error('Lockfile digest mismatch'),
  ]) {
    let calls = 0
    await assert.rejects(
      retryGit(async () => {
        calls++
        throw failure
      }, controller.signal),
      failure,
    )
    assert.equal(calls, 1)
  }
  let calls = 0
  await assert.rejects(
    retryGit(async () => {
      calls++
      controller.abort()
      throw Object.assign(new Error(), { cmd: 'git clone', stderr: 'connection reset' })
    }, controller.signal),
    { name: 'AbortError' },
  )
  assert.equal(calls, 1)
})

test('registry identities are exact, scoped and canonical', () => {
  assert.ok(isPackageName('@owner/pkg.js'))
  assert.ok(exactVersion('2.0.0-rc.1+9df'))
  assert.ok(isDigest(pico))
  assert.equal(
    tarballUrl('@owner/pkg.js', '2.0.0'),
    'https://registry.npmjs.org/@owner/pkg.js/-/pkg.js-2.0.0.tgz',
  )
  for (const name of [
    '@bad/../pkg',
    '@owner/pkg?download',
    '\u0000hidden',
    'owner/pkg',
    '@missing',
    'x'.repeat(215),
    null,
  ]) {
    assert.equal(isPackageName(name), false)
  }
  for (const version of [
    '*',
    'v1.2.3',
    '^1.2.3',
    '1.02.3',
    '1.2.3-01',
    '1.2.3-alpha..3',
    '1.2.3+',
    `1.2.3-${'a'.repeat(128)}`,
  ]) {
    assert.equal(exactVersion(version), false)
  }
  assert.equal(isDigest(`sha512-${'B'.repeat(86)}==`), false)
  assert.equal(isDigest(`${pico} `), false)
})

test('the shipped Vite 6 lock points at the exact picocolors artifact and source line', () => {
  const vite = lookup('picocolors', '1.1.1').find(
    (lock) => lock.repo === 'vitejs/vite' && lock.ref === 'v6.0.0',
  )
  assert.ok(vite)
  assert.equal(
    vite.url,
    'https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L5768-L5769',
  )
  assert.equal(vite.committedAt, '2024-11-26T09:34:41.000Z')
  assert.equal(vite.sourceSha256, '16e2069923d57d0d4782e61da1fc53c9d27185709f543eac3f80e14541cf9635')
  assert.equal(vite.integrity, pico)
  assert.ok(versions('picocolors').includes('1.1.1'))
  assert.equal(
    lookup('picocolors', '1.1.0').some((lock) => lock.sha === vite.sha),
    false,
  )
  assert.deepEqual(lookup('picocolors', '^1.1.1'), [])
  assert.deepEqual(lookup('picocolors', '__proto__'), [])
  assert.deepEqual(versions('__proto__'), [])
})

test('the VS Code npm lock keeps two separate ms versions and exact evidence ranges', () => {
  const ms = (version: string) =>
    lookup('ms', version).find((lock) => lock.repo === 'microsoft/vscode' && lock.ref === '1.96.0')
  const release = ms('2.1.3')
  assert.ok(release)
  assert.equal(
    release.url,
    'https://github.com/microsoft/vscode/blob/138f619c86f1199955d53b4166bef66ef252935c/package-lock.json#L6218-L6221',
  )
  assert.equal(
    release.integrity,
    'sha512-6FlzubTLZG3J2a/NVCAleEhjzq5oxgHyaCU9yYXvcLsvoVaHJq/s5xXI6/XXP6tz7R9xAOtHnSO/tXtF3WRTlA==',
  )
  const older = ms('2.1.2')
  assert.ok(older)
  assert.notEqual(older.integrity, release.integrity)
  assert.notEqual(older.line, release.line)
})

test('a passport joins exact release bytes in other repositories after publication and counts each repo once', () => {
  const key = '/pr/alexeyraspopov/picocolors/87'
  const pull = fromPath(key)
  assert.ok(pull)
  const sample: RecordSet = JSON.parse(
    readFileSync(new URL('../data/examples.json', import.meta.url), 'utf8'),
  )[key]
  const vite = lookup('picocolors', '1.1.1').filter(
    (l) => l.repo === 'vitejs/vite' && ['v6.0.0', 'v7.0.0'].includes(l.ref),
  )
  assert.equal(vite.length, 2)
  const stale = { ...vite[0], repo: 'some/stale', committedAt: '2024-10-16T18:20:03.920Z' }
  const same = { ...vite[0], repo: sample.pulls[0].repo.toUpperCase() }
  const mismatch = { ...vite[0], repo: 'other/digest', integrity: other }
  const report = materialize(pull, sample, coverage, (name, version) =>
    name === 'picocolors' && version === '1.1.1' ? [same, stale, mismatch, ...vite] : [],
  )
  assert.deepEqual(
    report.routes.flatMap((r) => r.locks),
    vite,
  )
  assert.equal(stats(report).projects, 1)
})

test('coverage accounts only for the unique pinned files declared in the manifest', () => {
  const entries = JSON.parse(readFileSync(new URL('../data/locks.sources.json', import.meta.url), 'utf8'))
  assert.deepEqual(
    snapshots.map(({ repo, path, ref }) => ({ repo, path, ref })),
    entries,
  )
  assert.equal(new Set(snapshots.map((s) => s.url)).size, coverage.snapshots)
  assert.equal(new Set(snapshots.map((s) => s.repo.toLowerCase())).size, coverage.projects)
  assert.equal(
    snapshots.reduce((n, s) => n + s.records, 0),
    coverage.records,
  )
  for (const file of snapshots) {
    assert.match(file.sha, /^[0-9a-f]{40}$/)
    assert.match(file.sha256, /^[0-9a-f]{64}$/)
    assert.ok(file.records > 0)
    assert.equal(file.url, `https://github.com/${file.repo}/blob/${file.sha}/${file.path}`)
  }
})

test('every stored record contains a canonical digest and points to an existing snapshot exactly once', () => {
  const index: LockIndex = JSON.parse(
    gunzipSync(readFileSync(new URL('../data/locks.json.gz', import.meta.url))).toString(),
  )
  const counts = snapshots.map(() => 0)
  assert.equal(Object.keys(index.packages).length, coverage.packages)
  for (const [name, versions] of Object.entries(index.packages)) {
    assert.ok(isPackageName(name))
    for (const [version, artifacts] of Object.entries(versions)) {
      assert.ok(exactVersion(version))
      assert.ok(artifacts.length)
      assert.equal(new Set(artifacts.map((a) => a.integrity)).size, artifacts.length)
      for (const { integrity, hits } of artifacts) {
        assert.ok(isDigest(integrity))
        assert.equal(new Set(hits.map(([id]) => id)).size, hits.length)
        for (const [id, line, endLine] of hits) {
          assert.ok(snapshots[id])
          assert.ok(Number.isSafeInteger(line) && line >= 1)
          if (endLine !== undefined) assert.ok(Number.isSafeInteger(endLine) && endLine > line)
          counts[id]++
        }
      }
    }
  }
  assert.deepEqual(
    counts,
    snapshots.map((s) => s.records),
  )
})

test('pnpm ignores the boot document and keeps exact line numbers in the project document', () => {
  const text = [
    '---',
    "lockfileVersion: '9.0'",
    'packages:',
    '  boot@1.2.3:',
    `    resolution: {integrity: ${other}}`,
    'snapshots:',
    '  boot@1.2.3: {}',
    '---',
    "lockfileVersion: '9.0'",
    'importers:',
    '  .:',
    '    dependencies:',
    "      '@team/tool': {specifier: ^1, version: 1.2.3(peer@2.0.0)}",
    'packages:',
    "  '@team/tool@1.2.3':",
    `    resolution: {integrity: ${pico}}`,
    'snapshots:',
    "  '@team/tool@1.2.3(peer@2.0.0)': {}",
    "  '@team/tool@1.2.3(peer@3.0.0)': {}",
  ].join('\r\n')
  assert.deepEqual(readLock(pnpm, text), [
    { name: '@team/tool', version: '1.2.3', line: 15, endLine: 16, integrity: pico },
  ])
})

test('pnpm drops patches, ranges, orphan metadata, non-registry identities and other hash targets', () => {
  const registry = { resolution: { integrity: pico } }
  const packages = {
    'allowed@2.0.0-rc.1': registry,
    'patched@2.0.0': registry,
    '@team/fix@2.0.0': registry,
    'suffix@2.0.0': registry,
    'orphan@2.0.0': registry,
    'stale@2.0.0': registry,
    'range@^2.0.0': registry,
    'custom@org:2.0.0': registry,
    'alternate@2.0.0': { resolution: { integrity: pico, tarball: 'https://example.org/alternate.tgz' } },
    'weird@2.0.0': { resolution: { integrity: pico, type: 'git' } },
    'revision@2.0.0': { resolution: { integrity: pico, revision: 1 } },
    'local@file:./src': registry,
    'tag@latest': registry,
    'invalid@1.0.0-01': registry,
    'missing@2.0.0': { resolution: {} },
  }
  const snapshots = Object.fromEntries(
    Object.keys(packages)
      .filter((k) => k !== 'orphan@2.0.0')
      .map((k) => [k === 'suffix@2.0.0' ? `${k}(patch_hash=abcdef)` : k, {}]),
  )
  const lock = {
    lockfileVersion: '9.0',
    importers: {
      '.': {
        dependencies: Object.fromEntries(
          Object.keys(packages)
            .filter((id) => id !== 'stale@2.0.0')
            .map((id) => {
              const i = id.lastIndexOf('@')
              const name = id.slice(0, i)
              const version = name === 'suffix' ? '2.0.0(patch_hash=abcdef)' : id.slice(i + 1)
              return [name, { version }]
            }),
        ),
      },
    },
    packages,
    snapshots,
    patchedDependencies: { 'patched@^2': {}, '@team/fix': {} },
  }
  assert.deepEqual(readLock(pnpm, JSON.stringify(lock)), [
    { name: 'allowed', version: '2.0.0-rc.1', line: 1, integrity: pico },
  ])
  assert.throws(() => readLock(pnpm, JSON.stringify({ ...lock, settings: { integrityTarget: 'tar' } })))
  assert.throws(() => readLock(pnpm, JSON.stringify({ ...lock, lockfileVersion: '6.0' })))
  assert.throws(() => readLock(pnpm, JSON.stringify({ ...lock, snapshots: null })))
})

test('pnpm follows resolved aliases and optional edges through cycles without inventing missing versions', () => {
  const registry = { resolution: { integrity: pico } }
  const text = JSON.stringify({
    lockfileVersion: '9.0',
    importers: {
      'packages/web': { devDependencies: { alias: { specifier: 'npm:tool@^1', version: 'tool@1.0.0' } } },
    },
    packages: {
      'tool@1.0.0': registry,
      'child@1.0.0': registry,
      'child@2.0.0': registry,
      'stale@1.0.0': registry,
    },
    snapshots: {
      'tool@1.0.0': { optionalDependencies: { child: '2.0.0' } },
      'child@2.0.0': { dependencies: { tool: '1.0.0' } },
      'child@1.0.0': { dependencies: { stale: '1.0.0' } },
      'stale@1.0.0': {},
    },
  })
  assert.deepEqual(
    readLock(pnpm, text).map((p) => `${p.name}@${p.version}`),
    ['tool@1.0.0', 'child@2.0.0'],
  )
})

function npmEntry(name: string, version = '1.2.3') {
  return {
    version,
    integrity: pico,
    resolved: `https://registry.npmjs.org/${name}/-/${name.split('/').at(-1)}-${version}.tgz`,
  }
}

test('resuming a pinned audit rechecks the bytes, revision, commit time and checkpoint age', () => {
  const source = { repo: 'test/downstream', ref: 'v2', path: npm }
  const bytes = Buffer.from(
    JSON.stringify({
      lockfileVersion: 3,
      packages: { '': { dependencies: { lib: '^1' } }, 'node_modules/lib': npmEntry('lib') },
    }),
  )
  const saved = {
    sha: '1'.repeat(40),
    committedAt: '2023-02-19T00:00:00.000Z',
    sha256: createHash('sha256').update(bytes).digest('hex'),
    base64: bytes.toString('base64'),
    fetchedAt: Date.now() - 1_000,
  }
  const encode = (change = {}) => gzipSync(JSON.stringify({ ...saved, ...change }))
  const result = restoreScan(source, encode())
  assert.ok(result)
  assert.deepEqual(result.pins, [{ name: 'lib', version: '1.2.3', integrity: pico, line: 1 }])
  const pin = result.snapshot
  assert.deepEqual(restoreScan(source, encode(), pin), result)
  for (const change of [
    { sha: '2'.repeat(40) },
    { committedAt: '2023-02-20T00:00:00.000Z' },
    { sha256: '2'.repeat(64) },
    { base64: Buffer.concat([bytes, Buffer.from('\n')]).toString('base64') },
    { fetchedAt: Date.now() - 86_400_000 },
    { fetchedAt: Date.now() + 86_400_000 },
  ])
    assert.equal(restoreScan(source, encode(change), pin), undefined)
  assert.equal(restoreScan(source, Buffer.from('truncated'), pin), undefined)
})

test('npm v2 and v3 use the actual package location, version and digest, excluding mixed source types', () => {
  const names =
    '@owner/lib other range tags alias renamed link bundled local git fake query short weak unknown escape'
  const packages = {
    '': {
      workspaces: ['packages/*'],
      dependencies: Object.fromEntries(names.split(' ').map((name) => [name, '^1'])),
    },
    'node_modules/app': { link: true, resolved: 'packages/app' },
    'node_modules/@owner/lib': npmEntry('@owner/lib'),
    'node_modules/other': { dependencies: { '@owner/lib': '*' } },
    'node_modules/other/node_modules/@owner/lib': npmEntry('@owner/lib'),
    'packages/app': { devDependencies: { dep: '*' } },
    'packages/app/node_modules/dep': { ...npmEntry('dep'), dev: true, optional: true },
    'node_modules/orphan': npmEntry('orphan'),
    'node_modules/range': npmEntry('range', '^1.0.0'),
    'node_modules/tags': npmEntry('tags', 'latest'),
    'node_modules/alias': { ...npmEntry('alias'), name: 'real' },
    'node_modules/renamed': npmEntry('real'),
    'node_modules/link': { ...npmEntry('link'), link: true },
    'node_modules/bundled': { ...npmEntry('bundled'), inBundle: true },
    'node_modules/local': { ...npmEntry('local'), resolved: 'file:../local.tgz' },
    'node_modules/git': { ...npmEntry('git'), resolved: 'git+https://github.com/owner/git#123' },
    'node_modules/fake': {
      ...npmEntry('fake'),
      resolved: 'https://registry.npmjs.org.attacker.invalid/fake/-/fake-1.2.3.tgz',
    },
    'node_modules/query': { ...npmEntry('query'), resolved: `${npmEntry('query').resolved}?mirror=true` },
    'node_modules/short': { ...npmEntry('short'), integrity: 'sha512-YQ==' },
    'node_modules/weak': { ...npmEntry('weak'), integrity: 'sha1-6PIzLkruk018oQTep/9QgxOph7s=' },
    'node_modules/unknown': { version: '1.2.3', integrity: pico },
    '../node_modules/escape': npmEntry('escape'),
  }
  for (const lockfileVersion of [2, 3]) {
    const text = JSON.stringify(
      { lockfileVersion, packages, dependencies: { legacy: npmEntry('legacy') } },
      null,
      2,
    )
    const pins = readLock(`apps/web/${npm}`, text)
    assert.deepEqual(
      pins.map((entry) => entry.name),
      ['@owner/lib', 'dep'],
    )
    assert.equal(text.split('\n')[pins[0].line - 1].trim(), '"node_modules/@owner/lib": {')
  }
  assert.throws(() => readLock(npm, JSON.stringify({ lockfileVersion: 1, packages })))
  assert.throws(() => readLock(npm, '{"lockfileVersion":3,"packages":{},"packages":{}}'))
  assert.throws(() => readLock('yarn.lock', '{}'))
})

test('npm honors a nearer nested resolution over a stale hoisted version', () => {
  const text = JSON.stringify({
    lockfileVersion: 3,
    packages: {
      '': { dependencies: { app: '^1' } },
      'node_modules/app': { ...npmEntry('app'), dependencies: { child: '*' } },
      'node_modules/app/node_modules/child': { ...npmEntry('child', '2.0.0'), dependencies: { peer: '*' } },
      'node_modules/child': npmEntry('child', '1.0.0'),
      'node_modules/peer': npmEntry('peer'),
    },
  })
  assert.deepEqual(
    readLock(npm, text).map((p) => `${p.name}@${p.version}`),
    ['app@1.2.3', 'child@2.0.0', 'peer@1.2.3'],
  )
})

test('only active workspace links and reachable local dependencies introduce npm roots', () => {
  const packages = {
    '': { workspaces: ['packages/*'], dependencies: { local: 'file:libs/current', ignored: '*' } },
    'packages/app': { devDependencies: { devtool: '*' } },
    'node_modules/app': { link: true, resolved: 'packages/app' },
    'libs/current': { dependencies: { kept: '*' } },
    'node_modules/local': { link: true, resolved: 'libs/current' },
    'packages/old': { dependencies: { stale: '*' } },
    'libs/abandoned': { dependencies: { forgotten: '*' } },
    'node_modules/abandoned': { link: true, resolved: 'libs/abandoned' },
    'packages/dropped': { extraneous: true, dependencies: { droppedChild: '*' } },
    'node_modules/dropped': { link: true, resolved: 'packages/dropped' },
    'node_modules/ignored': { ...npmEntry('ignored'), extraneous: true, dependencies: { alsoIgnored: '*' } },
    ...Object.fromEntries(
      ['devtool', 'kept', 'stale', 'forgotten', 'droppedChild', 'alsoIgnored'].map((id) => [
        `node_modules/${id}`,
        npmEntry(id),
      ]),
    ),
  }
  for (const lockfileVersion of [2, 3]) {
    assert.deepEqual(
      readLock(npm, JSON.stringify({ lockfileVersion, packages }))
        .map((pin) => pin.name)
        .sort(),
      ['devtool', 'kept'],
    )
  }
})

test('a pnpm package name that disagrees with its key cannot verify a destination', () => {
  const text = JSON.stringify({
    lockfileVersion: '9.0',
    importers: { '.': { dependencies: { foo: { specifier: '*', version: '1.2.3' } } } },
    packages: { 'foo@1.2.3': { name: 'bar', resolution: { integrity: pico } } },
    snapshots: { 'foo@1.2.3': {} },
  })
  assert.deepEqual(readLock(pnpm, text), [])
})

test('out-of-tree roots and path-shaped dependency keys cannot activate orphaned npm entries', () => {
  const text = JSON.stringify({
    lockfileVersion: 3,
    packages: {
      '': { dependencies: { 'decoy/node_modules/hidden': '*' } },
      '../elsewhere': { dependencies: { forged: '*' } },
      'node_modules/forged': npmEntry('forged'),
      'node_modules/decoy/node_modules/hidden': npmEntry('hidden'),
    },
  })
  assert.deepEqual(readLock(npm, text), [])
})

test('equal version labels with different bytes keep separate snapshot references', () => {
  const makeScan = (i: number, integrity: string) => ({
    snapshot: { ...snapshots[i], records: 1 },
    pins: [{ name: 'constructor', version: '1.2.3', integrity, line: i + 3 }],
  })
  const a = makeScan(0, pico)
  const b = makeScan(1, other)
  const c = makeScan(2, pico)
  const data = build([a, b, c], coverage.updatedAt)
  assert.deepEqual(data.packages[a.pins[0].name]['1.2.3'], [
    {
      integrity: pico,
      hits: [
        [0, 3],
        [2, 5],
      ],
    },
    { integrity: other, hits: [[1, 4]] },
  ])
  assert.throws(() => build([a, a], coverage.updatedAt))
  assert.throws(() => build([], coverage.updatedAt))
})

test('source configuration cannot select a local path, option, other hostname or arbitrary file', () => {
  const source = { repo: 'org/name', ref: 'v1.0.1', path: 'packages/demo/pnpm-lock.yaml' }
  assert.doesNotThrow(() => validateSource(source))
  for (const repo of [
    'evil.org/a/b',
    'org/name/../x',
    'https://evil/org',
    'a@evil/a',
    'foo/..',
    'foo/a?query',
  ]) {
    assert.throws(() => validateSource({ ...source, repo }))
  }
  for (const path of [
    '/pnpm-lock.yaml',
    '../package-lock.json',
    'bad\\pnpm-lock.yaml',
    'README.md',
    'x//pnpm-lock.yaml',
    'a/%2e%2e/pnpm-lock.yaml',
  ]) {
    assert.throws(() => validateSource({ ...source, path }))
  }
  for (const ref of ['--upload-pack=abc', '../a', 'file:foo', 'foo\nbar', 'A//B']) {
    assert.throws(() => validateSource({ ...source, ref }))
  }
})
