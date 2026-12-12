import type { Coverage, Lock } from './locks.ts'
import {
  type Contribution,
  DataError,
  type Issue,
  type PackageEvidence,
  type Release,
  type Stage,
} from './model.ts'

export type Target = { kind: 'pr'; repo: string; number: number } | { kind: 'user'; login: string }

export interface Progress {
  stage: Stage
  detail: string
  current: number
  total: number
}
export type Event =
  | { type: 'progress'; progress: Progress }
  | { type: 'result'; report: Passport }
  | { type: 'error'; issue: Issue; retryAt?: string }

export interface RecordSet {
  author: string
  checkedAt: string
  pulls: Contribution[]
  totalMerged?: number
  recent?: { repo: string; number: number; title: string }[]
  issues: Issue[]
  retryAt?: string
}

export interface Passport extends RecordSet {
  path: string
  coverage: Coverage
  routes: Route[]
  cached?: boolean
  previous?: boolean
}

export interface Route {
  pull: number
  pkg: number
  release: number
  locks: Lock[]
}

export interface Focus {
  routeIndex: number
  lockIndex: number
}

export const revision = (l: Pick<Lock, 'sha' | 'ref'>) => (l.ref === 'HEAD' ? l.sha.slice(0, 7) : l.ref)

export function stampText(p: Passport, route?: Route) {
  if (route) return route.locks.length ? 'LOCK VERIFIED' : 'NPM RELEASE'
  const s = stats(p)
  return s.projects ? 'LOCK VERIFIED' : s.releases ? 'NPM RELEASE' : s.merged ? 'PR MERGED' : 'OPEN SOURCE'
}

function routeKey(passport: Passport, route: Route) {
  const { pull, pkg, release } = routeDetails(passport, route)
  return [pull.repo, pull.number, pkg.name, release.version].join(':')
}
const lockKey = (lock: Lock) => [lock.repo, lock.sha, lock.path].join(':')

// Share stable evidence identifiers. Array positions change when the index is rebuilt.
export function focusQuery(passport: Passport, focus: Focus) {
  const route = passport.routes[focus.routeIndex]
  const params = new URLSearchParams()
  if (route) {
    params.set('via', routeKey(passport, route))
    const lock = route.locks[focus.lockIndex]
    if (lock) params.set('to', lockKey(lock))
  }
  return params.toString()
}
export function readFocus(passport: Passport, query: URLSearchParams) {
  const routeIndex = query.has('via')
    ? passport.routes.findIndex((r) => routeKey(passport, r) === query.get('via'))
    : 0
  const lockIndex = query.has('to')
    ? (passport.routes[routeIndex]?.locks.findIndex((l) => lockKey(l) === query.get('to')) ?? -1)
    : 0
  return {
    routeIndex: Math.max(0, routeIndex),
    lockIndex: Math.max(0, lockIndex),
    missing: routeIndex < 0 || lockIndex < 0,
  }
}

export function routeDetails(report: Passport, route: Route) {
  const pull: Contribution = report.pulls[route.pull]
  const pkg: PackageEvidence = pull.packages[route.pkg]
  const release: Release = pkg.releases[route.release]
  return { pull, pkg, release, locks: route.locks }
}

export const loginPattern = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i
const repoPattern = /^(?!\.{1,2}$)[a-z\d_.-]{1,100}$/i
export function validRepo(name: string) {
  const parts = name.split('/')
  return parts.length === 2 && loginPattern.test(parts[0]) && repoPattern.test(parts[1])
}
export function parseTarget(input: string): Target | undefined {
  const text = input.trim()
  const login = text.replace(/^@/, '')
  if (loginPattern.test(login)) return { kind: 'user', login }
  const match =
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/?#\s]+)(?:\/([^/?#\s]+)\/pull\/([1-9]\d{0,9})(?:\/(?:files|commits|checks))?)?\/?(?:[?#][^\s]*)?$/i.exec(
      text,
    )
  if (!match || !loginPattern.test(match[1])) return
  if (!match[2]) return { kind: 'user', login: match[1] }
  if (repoPattern.test(match[2]))
    return { kind: 'pr', repo: `${match[1]}/${match[2]}`, number: Number(match[3]) }
}

export function pathFor(target: Target) {
  return (target.kind === 'user' ? `/u/${target.login}` : `/pr/${target.repo}/${target.number}`).toLowerCase()
}
export function fromPath(path: string) {
  const parts = path.split('/')
  if (parts[0]) return
  if (parts[1] === 'u' && parts.length === 3 && loginPattern.test(parts[2])) return parseTarget(parts[2])
  if (parts[1] === 'pr' && parts.length === 5 && /^\d+$/.test(parts[4]))
    return parseTarget(`https://github.com/${parts[2]}/${parts[3]}/pull/${parts[4]}`)
}

export function projectCount(routes: Route[]) {
  return new Set(routes.flatMap((route) => route.locks.map((lock) => lock.repo.toLowerCase()))).size
}

export function stats(passport: Passport) {
  const merged = passport.pulls.filter((p) => p.state === 'merged')
  return {
    merged: merged.length,
    sources: new Set(merged.map((p) => p.repo.toLowerCase())).size,
    projects: projectCount(passport.routes),
    releases: new Set(
      passport.routes.map((r) => {
        const { pkg, release } = routeDetails(passport, r)
        return `${pkg.name}@${release.version}`
      }),
    ).size,
  }
}

export function preview(passport: Passport) {
  const { pull, pkg, release, locks } = routeDetails(passport, passport.routes[0])
  // Keep each repository's first snapshot. A user may open an older
  // landing page after a refresh has already reordered the scan.
  const stops: Record<string, string> = {}
  for (const lock of locks) stops[lock.repo] ??= lockKey(lock)
  return {
    path: passport.path,
    via: routeKey(passport, passport.routes[0]),
    author: passport.author,
    repo: pull.repo,
    number: pull.number,
    title: pull.title,
    packageName: pkg.name,
    version: release.version,
    projects: projectCount([passport.routes[0]]),
    end: { repo: locks[0].repo, ref: locks[0].ref, sha: locks[0].sha },
    stops,
  }
}
export type Preview = ReturnType<typeof preview>

export function previewLink(item: Preview, repo?: string) {
  const query = new URLSearchParams({ via: item.via })
  if (repo && item.stops[repo]) query.set('to', item.stops[repo])
  return `${item.path}?${query}`
}
export function issueOf(error: unknown): Issue {
  return error instanceof Error && error.name === 'AbortError'
    ? 'timeout'
    : error instanceof DataError
      ? error.code
      : 'unavailable'
}
