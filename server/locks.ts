import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { lockAt } from './proof.ts'

export interface Lock {
  repo: string
  ref: string
  sha: string
  path: string
  line: number
  endLine?: number
  integrity: string
  url: string
  committedAt?: string
  sourceSha256?: string
}

export interface Coverage {
  updatedAt: string
  projects: number
  snapshots: number
  packages: number
  records: number
}

export interface Snapshot {
  repo: string
  ref: string
  sha: string
  path: string
  committedAt: string
  sha256: string
  records: number
  url: string
}

// Share repeated integrity strings across projects, but never across artifacts
// with different digests, even when the version labels are identical.
interface Artifact {
  integrity: string
  hits: [snapshot: number, line: number, endLine?: number][]
}

export interface LockIndex {
  updatedAt: string
  snapshots: Snapshot[]
  packages: Record<string, Record<string, Artifact[]>>
}

const bytes = readFileSync(new URL('../data/locks.json.gz', import.meta.url))
const index: LockIndex = JSON.parse(gunzipSync(bytes, { maxOutputLength: 64 * 1024 * 1024 }).toString())
// Pages serializes this same in-memory snapshot, even if a refresh finishes during a build.
export const packages: Readonly<LockIndex['packages']> = index.packages
export const snapshots = index.snapshots
export const coverage: Coverage = {
  updatedAt: index.updatedAt,
  projects: new Set(snapshots.map((s) => s.repo.toLowerCase())).size,
  snapshots: snapshots.length,
  packages: Object.keys(index.packages).length,
  records: snapshots.reduce((n, s) => n + s.records, 0),
}

export function versions(name: string): string[] {
  if (!Object.hasOwn(index.packages, name)) return []
  const versions = index.packages[name]
  const count = (v: string) => versions[v].reduce((n, artifact) => n + artifact.hits.length, 0)
  return Object.keys(versions).sort(
    (a, b) => count(b) - count(a) || b.localeCompare(a, 'en', { numeric: true }),
  )
}

export function lookup(name: string, version: string): Lock[] {
  if (!Object.hasOwn(index.packages, name) || !Object.hasOwn(index.packages[name], version)) return []
  return index.packages[name][version].flatMap(({ integrity, hits }) =>
    hits.map(([id, line, endLine]) => lockAt(snapshots[id], { integrity, line, endLine })),
  )
}
