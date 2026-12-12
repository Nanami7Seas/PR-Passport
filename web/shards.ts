import { gunzip, readBytes, sha256 } from '../server/bytes.ts'
import type { Coverage, LockIndex, Snapshot } from '../server/locks.ts'
import { DataError } from '../server/model.ts'
import { lockAt } from '../server/proof.ts'

export interface Manifest {
  format: 1
  directory: string
  shards: string[]
}

interface Directory {
  coverage: Coverage
  names: string[]
  snapshots: Snapshot[]
}
type Bucket = LockIndex['packages']

function decode(bytes: Uint8Array) {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new DataError('invalid')
  }
}

// The directory and every shard belong to one manifest. If the host switches
// releases mid-scan, a missing or changed file must not produce a zero count.
export async function openIndex(
  signal?: AbortSignal,
  expectedVersion?: string,
  base = `${import.meta.env?.BASE_URL ?? '/'}data/`,
) {
  async function download(file: string, limit: number) {
    const timeout = AbortSignal.timeout(15_000)
    const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout
    try {
      const res = await fetch(base + file, {
        credentials: 'omit',
        redirect: 'error',
        cache: file === 'manifest.json' ? 'no-cache' : 'default',
        signal: deadline,
      })
      if (!res.ok) {
        await res.body?.cancel()
        throw new DataError('unavailable')
      }
      return await readBytes(res.body, limit, deadline)
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof DataError) throw error
      throw new DataError(timeout.aborted ? 'timeout' : 'network')
    }
  }

  async function part(digest: string) {
    if (!/^[a-f0-9]{64}$/.test(digest)) throw new DataError('invalid')
    const bytes = await download(`${digest}.bin`, 1024 * 1024)
    if ((await sha256(bytes)) !== digest) throw new DataError('invalid')
    return decode(await gunzip(bytes, 8 * 1024 * 1024, signal))
  }

  const bytes = await download('manifest.json', 16 * 1024)
  const version = await sha256(bytes)
  if (expectedVersion && expectedVersion !== version) throw new DataError('unavailable')
  const manifest: Manifest = decode(bytes)
  if (manifest?.format !== 1 || !Array.isArray(manifest.shards) || manifest.shards.length !== 64)
    throw new DataError('invalid')
  const { names, coverage, snapshots }: Directory = await part(manifest.directory)
  const known = new Set(names)
  if (known.size !== coverage.packages || snapshots.length !== coverage.snapshots)
    throw new DataError('invalid')
  const loaded = new Map<string, Bucket[string]>()
  const pending = new Map<string, Promise<void>>()

  async function prepare(name: string) {
    signal?.throwIfAborted()
    if (!known.has(name) || loaded.has(name)) return
    const hash = await sha256(new TextEncoder().encode(name))
    if (loaded.has(name)) return
    const digest = manifest.shards[Number.parseInt(hash.slice(0, 2), 16) >> 2]
    let job = pending.get(digest)
    if (!job) {
      job = part(digest)
        .then((entries: Bucket) => {
          for (const [key, records] of Object.entries(entries)) loaded.set(key, records)
        })
        .finally(() => pending.delete(digest))
      pending.set(digest, job)
    }
    await job
    if (!loaded.has(name)) throw new DataError('invalid')
  }

  function lookup(name: string, label: string) {
    const records = loaded.get(name)
    if (!records && known.has(name)) throw new DataError('unavailable')
    if (!records || !Object.hasOwn(records, label)) return []
    return records[label].flatMap(({ integrity, hits }) =>
      hits.map(([id, line, endLine]) => lockAt(snapshots[id], { integrity, line, endLine })),
    )
  }

  return {
    coverage,
    version,
    has: (name: string) => known.has(name),
    versions: (name: string) => Object.keys(loaded.get(name) ?? {}),
    prepare,
    lookup,
  }
}
