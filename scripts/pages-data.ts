import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { coverage, type LockIndex, packages, snapshots, versions } from '../server/locks.ts'
import { preview, validRepo } from '../server/passport.ts'
import { examples } from '../server/service.ts'
import type { Manifest } from '../web/shards.ts'

function sha256(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex')
}

/** Generate a complete release in the build directory before uploading it to Pages. */
export function writePagesData(root: string) {
  function write(path: string, value: unknown) {
    const file = join(root, path)
    mkdirSync(dirname(file), { recursive: true })
    const bytes = Buffer.from(JSON.stringify(value))
    writeFileSync(file, bytes)
    return sha256(bytes)
  }
  function compress(value: unknown) {
    // An opaque extension prevents static hosts from decoding gzip before verification.
    const bytes = gzipSync(JSON.stringify(value), { level: 9 })
    const digest = sha256(bytes)
    writeFileSync(join(root, `${digest}.bin`), bytes)
    return digest
  }
  mkdirSync(root, { recursive: true })
  const buckets: LockIndex['packages'][] = Array.from({ length: 64 }, () => Object.create(null))
  const names = Object.keys(packages).sort()
  for (const name of names) {
    const bucket = createHash('sha256').update(name).digest()[0] >> 2
    // Preserve the server's exact release ranking. Semver labels are non-integer keys.
    buckets[bucket][name] = Object.fromEntries(versions(name).map((v) => [v, packages[name][v]]))
  }
  const manifest: Manifest = {
    format: 1,
    directory: compress({ names, snapshots, coverage }),
    shards: buckets.map(compress),
  }
  const version = write('manifest.json', manifest)
  if (examples.length < 4) throw new Error('A featured route no longer has a verified destination')
  const featured = examples.map((passport) => ({
    ...preview(passport),
    sha256: write(`examples${passport.path}.json`, { ...passport, cached: true }),
  }))
  const repo = process.env.GITHUB_REPOSITORY
  const repository = repo && validRepo(repo) ? `https://github.com/${repo}` : undefined
  write('coverage.json', { version, coverage, snapshots })
  write('explore.json', { version, coverage, examples: featured, repository })
  return version
}

if (import.meta.main) {
  const version = writePagesData('dist-pages/data')
  console.log(`Packaged ${coverage.records} records into 64 shards. Index ${version.slice(0, 12)}`)
}
