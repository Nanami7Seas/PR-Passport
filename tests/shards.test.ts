import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, type TestContext, test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { build } from '../scripts/index.ts'
import { writePagesData } from '../scripts/pages-data.ts'
import { sha256 } from '../server/bytes.ts'
import { coverage, lookup, snapshots, versions } from '../server/locks.ts'
import { preview } from '../server/passport.ts'
import { examples } from '../server/service.ts'
import { type Manifest, openIndex } from '../web/shards.ts'

const root = mkdtempSync(join(tmpdir(), 'passport-shards-'))
after(() => rmSync(root, { recursive: true, force: true }))
const version = writePagesData(root)
const read = (name: string) => readFileSync(join(root, name))
const manifest: Manifest = JSON.parse(read('manifest.json').toString())
const base = 'https://example.org/PR-Passport/data/'

function serve(t: TestContext) {
  const files: string[] = []
  const failures = new Map<string, Response>()
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(init.credentials, 'omit')
    assert.ok(url.startsWith(base))
    const name = url.slice(base.length)
    files.push(name)
    return failures.get(name) ?? new Response(read(name))
  })
  return { files, failures }
}

test('all featured reports come from the shared materializer and share the manifest version', async () => {
  const catalog = JSON.parse(read('explore.json').toString())
  assert.equal(catalog.version, version)
  assert.deepEqual(catalog.coverage, coverage)
  assert.deepEqual(JSON.parse(read('coverage.json').toString()), { version, coverage, snapshots })
  assert.equal(catalog.examples.length, examples.length)
  for (const [i, passport] of examples.entries()) {
    const bytes = read(`examples${passport.path}.json`)
    assert.deepEqual(catalog.examples[i], { ...preview(passport), sha256: await sha256(bytes) })
    assert.deepEqual(JSON.parse(bytes.toString()), JSON.parse(JSON.stringify({ ...passport, cached: true })))
  }
})

test('directory and one bucket suffice for one package, even with concurrent requests', async (t) => {
  const { files } = serve(t)
  const index = await openIndex(t.signal, version, base)
  assert.equal(index.has('picocolors'), true)
  assert.equal(index.has('__proto__'), false)
  await index.prepare('__proto__')
  assert.deepEqual(index.lookup('__proto__', '1.1.1'), [])
  assert.equal(files.length, 2)
  await Promise.all([index.prepare('picocolors'), index.prepare('picocolors')])
  await index.prepare('picocolors')
  assert.equal(files.length, 3)
  assert.deepEqual(index.versions('picocolors'), versions('picocolors'))
  assert.deepEqual(index.lookup('picocolors', '1.1.1'), lookup('picocolors', '1.1.1'))
  assert.deepEqual(index.lookup('picocolors', 'constructor'), [])
})

test('all 64 browser shards reproduce the Node ranking and every pinned record', async (t) => {
  const { files } = serve(t)
  const index = await openIndex(t.signal, version, base)
  const { names } = JSON.parse(gunzipSync(read(`${manifest.directory}.bin`)).toString())
  assert.deepEqual(index.coverage, coverage)
  let records = 0
  for (const name of names) {
    await index.prepare(name)
    assert.deepEqual(index.versions(name), versions(name))
    for (const label of index.versions(name)) {
      const matches = index.lookup(name, label)
      assert.deepEqual(matches, lookup(name, label))
      records += matches.length
    }
  }
  assert.equal(records, coverage.records)
  assert.equal(files.length, 66)
})

test('a stale version, corrupted shard or aborted fetch cannot masquerade as no matches', async (t) => {
  const { files, failures } = serve(t)
  await assert.rejects(openIndex(t.signal, 'a'.repeat(64), base), { code: 'unavailable' })
  assert.deepEqual(files, ['manifest.json'])
  const controller = new AbortController()
  const index = await openIndex(controller.signal, version, base)
  for (const digest of manifest.shards) failures.set(`${digest}.bin`, new Response('changed bytes'))
  await assert.rejects(index.prepare('picocolors'), { code: 'invalid' })
  assert.throws(() => index.lookup('picocolors', '1.1.1'), { code: 'unavailable' })
  failures.clear()
  await index.prepare('picocolors')
  assert.ok(index.lookup('picocolors', '1.1.1').length)
  controller.abort()
  await assert.rejects(index.prepare('debug'), { name: 'AbortError' })
})

test('appending snapshots preserves prior IDs, produces the same bytes and rejects duplicates', () => {
  const pins = lookup('picocolors', '1.1.1')
    .slice(0, 2)
    .map((lock, i) => ({
      snapshot: { ...snapshots[i], records: 1 },
      pins: [{ name: 'picocolors', version: '1.1.1', line: lock.line, integrity: lock.integrity }],
    }))
  const initial = build([pins[0]], 'previous')
  const original = JSON.stringify(initial)
  const extended = build([pins[1]], 'current', initial)
  assert.equal(JSON.stringify(initial), original)
  assert.equal(JSON.stringify(extended), JSON.stringify(build(pins, 'current')))
  assert.throws(() => build([pins[0]], 'current', initial), /duplicate/)
})
