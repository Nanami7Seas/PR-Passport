export type Stage = 'profile' | 'search' | 'pull' | 'package' | 'release' | 'artifact' | 'locks'

export type Issue =
  | 'unmerged'
  | 'no-source'
  | 'no-package'
  | 'no-release'
  | 'no-head'
  | 'no-repository'
  | 'unsupported-archive'
  | 'unrelated'
  | 'reverted'
  | 'mismatch'
  | 'unpacked'
  | 'limited'
  | 'not-found'
  | 'rate-limit'
  | 'timeout'
  | 'network'
  | 'invalid'
  | 'too-large'
  | 'unavailable'

// A missing subordinate resource can interrupt a scan after a public PR
// was resolved. Top-level 404s are propagated directly by the service.
export const interruptedIssues: Issue[] = [
  'rate-limit',
  'timeout',
  'network',
  'unavailable',
  'too-large',
  'invalid',
  'not-found',
]

export interface Source {
  json<T>(url: string): Promise<T>
  bytes(url: string): Promise<Uint8Array>
  signal?: AbortSignal
  // A compact name directory ranks profile candidates before any shard is downloaded.
  has?(name: string): boolean
  prepare?(name: string): Promise<void>
  versions(name: string): string[]
}

export class DataError extends Error {
  code: Issue
  retryAt?: string
  constructor(code: Issue, retryAt?: string) {
    super(code)
    this.code = code
    this.retryAt = retryAt
  }
}

export interface Release {
  version: string
  publishedAt: string
  gitHead: string
  integrity: string
  tarball: string
  fileBlob: string
  method: 'exact' | 'tokens'
  line?: number
}
export interface PackageEvidence {
  name: string
  directory: string
  file: string
  mergeBlob: string
  releases: Release[]
  candidates?: string[]
}
export interface Contribution {
  repo: string
  number: number
  title: string
  author: string
  state: 'merged' | 'open' | 'closed'
  mergedAt?: string
  mergeSha?: string
  packages: PackageEvidence[]
  issues: Issue[]
  retryAt?: string
}
