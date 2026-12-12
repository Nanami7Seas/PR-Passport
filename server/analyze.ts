import type { Coverage, Lock } from './locks.ts'
import { type Contribution, DataError, interruptedIssues, type Source, type Stage } from './model.ts'
import {
  issueOf,
  loginPattern,
  type Passport,
  type Progress,
  pathFor,
  projectCount,
  type RecordSet,
  type Route,
  type Target,
  validRepo,
} from './passport.ts'
import { isDigest } from './registry.ts'

export type Inspector = (
  source: Source,
  repo: string,
  number: number,
  notify: (stage: Stage, detail: string) => void,
) => Promise<Contribution>
type Pull = Extract<Target, { kind: 'pr' }>
interface Search {
  total_count: number
  incomplete_results: boolean
  items: {
    number: number
    title?: string
    user?: { login: string }
    repository_url: string
    pull_request?: unknown
  }[]
}

export const batchSize = 5

// These hints only order the work. Neither a title nor a matching repo name
// can establish package identity, a published change or a downstream match.
export function selectPulls<T extends { repo: string; number: number; title: string }>(
  pulls: T[],
  source: Pick<Source, 'versions' | 'has'>,
) {
  const score = (pull: T) => {
    const name = pull.repo.split('/')[1].toLowerCase()
    const indexed = source.has?.(name) ?? source.versions(name).length > 0
    const metadata =
      /^(?:(?:docs?|ci|test|chore|build|style)(?:\([^)]*\))?!?:|(?:update|bump) (?:readme|dependencies|deps?\b)|release v?\d)/i.test(
        pull.title.trim(),
      )
    return Number(indexed) * 2 - Number(metadata) * 3
  }
  const ranked = pulls.slice().sort((a, b) => score(b) - score(a))
  const distinct = ranked.filter((p, i) => ranked.findIndex((other) => other.repo === p.repo) === i)
  // Give another change in a promising library a chance when its most
  // recent PR touched only tests. Keep several different projects in view.
  const candidates = ranked.filter((p) => score(p) > 0)
  const first = distinct.filter((p) => score(p) > 0)
  return [...new Set([...first, ...candidates.slice(0, 3), ...distinct, ...ranked])].slice(0, batchSize)
}

export async function discover(source: Source, login: string, emit: (p: Progress) => void) {
  emit({ stage: 'profile', detail: login, current: 0, total: 0 })
  const profile = await source.json<{ login: string }>(`https://api.github.com/users/${login}`)
  if (!loginPattern.test(profile.login) || profile.login.toLowerCase() !== login.toLowerCase())
    throw new DataError('invalid')
  emit({ stage: 'search', detail: profile.login, current: 0, total: 0 })
  const search = new URL('https://api.github.com/search/issues')
  search.search = new URLSearchParams({
    q: `is:public is:pr is:merged author:${profile.login}`,
    sort: 'updated',
    order: 'desc',
    per_page: '30',
  }).toString()
  const result = await source.json<Search>(search.href)
  if (!Number.isInteger(result.total_count) || !Array.isArray(result.items)) throw new DataError('invalid')
  const pulls: (Pull & { title: string })[] = []
  for (const item of result.items.slice(0, 30)) {
    const repo = item.repository_url?.replace(/^https:\/\/api.github.com\/repos\//, '')
    if (
      !repo ||
      !item.pull_request ||
      !validRepo(repo) ||
      !Number.isSafeInteger(item.number) ||
      item.number <= 0 ||
      item.user?.login?.toLowerCase() !== profile.login.toLowerCase()
    )
      continue
    pulls.push({ kind: 'pr', repo, number: item.number, title: item.title ?? '' })
  }
  const selection = selectPulls(pulls, source)
  const recent = pulls.map(({ repo, number, title }) => ({ repo, number, title }))
  return {
    author: profile.login,
    total: result.total_count,
    selection,
    recent,
    incomplete: result.incomplete_results || selection.length < Math.min(batchSize, result.total_count),
  }
}

export async function analyze(
  target: Target,
  source: Source,
  inspect: Inspector,
  emit: (p: Progress) => void,
): Promise<RecordSet> {
  const result: RecordSet = { author: '', checkedAt: new Date().toISOString(), pulls: [], issues: [] }
  let selection: Pull[]
  if (target.kind === 'user') {
    const found = await discover(source, target.login, emit)
    result.author = found.author
    result.totalMerged = found.total
    result.recent = found.recent
    if (found.incomplete) result.issues.push('limited')
    selection = found.selection
  } else selection = [target]
  for (const [index, targetPr] of selection.entries()) {
    const notify = (stage: Stage, detail: string) =>
      emit({ stage, detail, current: index + 1, total: selection.length })
    try {
      const pull = await inspect(source, targetPr.repo, targetPr.number, notify)
      if (
        target.kind === 'user' &&
        (pull.author.toLowerCase() !== result.author.toLowerCase() || pull.state !== 'merged')
      ) {
        result.issues.push('invalid')
        continue
      }
      result.author ||= pull.author
      result.pulls.push(pull)
      if (pull.issues.includes('rate-limit') || pull.issues.includes('timeout')) {
        result.retryAt = pull.retryAt
        result.issues.push(...pull.issues.filter((i) => i === 'rate-limit' || i === 'timeout'))
        break
      }
    } catch (error) {
      if (target.kind === 'pr' || !(error instanceof DataError)) throw error
      result.issues.push(error.code)
      result.retryAt = error.retryAt
      if (error.code === 'rate-limit' || error.code === 'timeout') break
    }
  }
  result.issues = [...new Set(result.issues)]
  emit({ stage: 'locks', detail: result.author, current: result.pulls.length, total: selection.length })
  return result
}

export function interrupted(set: RecordSet) {
  return [...set.issues, ...set.pulls.flatMap((p) => p.issues)].some((issue) =>
    interruptedIssues.includes(issue),
  )
}

// A refresh can find a different release of the same package. Comparing only
// counts would silently discard the last verified version during an outage.
export function lostEvidence(saved: RecordSet, next: RecordSet) {
  function keys(set: RecordSet) {
    return set.pulls.flatMap((pull) => {
      const key = `${pull.repo}#${pull.number}`
      return [
        key,
        ...pull.packages.flatMap((pkg) =>
          pkg.releases.map((r) => [key, pkg.name, r.version, r.integrity].join('|')),
        ),
      ]
    })
  }
  const retained = new Set(keys(next))
  return keys(saved).some((key) => !retained.has(key))
}

export function materialize(
  target: Target,
  set: RecordSet,
  coverage: Coverage,
  lookup: (name: string, version: string) => Lock[],
): Passport {
  const routes: Route[] = []
  for (const [pull, pr] of set.pulls.entries()) {
    if (pr.state !== 'merged' || !pr.mergeSha || !pr.mergedAt) continue
    for (const [pkg, p] of pr.packages.entries()) {
      for (const [release, r] of p.releases.entries()) {
        const locks = lookup(p.name, r.version).filter(
          (l) =>
            l.repo.toLowerCase() !== pr.repo.toLowerCase() &&
            l.integrity === r.integrity &&
            isDigest(l.integrity) &&
            (!l.committedAt || Date.parse(l.committedAt) >= Date.parse(r.publishedAt)),
        )
        routes.push({ pull, pkg, release, locks })
      }
    }
  }
  routes.sort((a, b) => projectCount([b]) - projectCount([a]))
  return { ...set, coverage, routes, path: pathFor(target) }
}

export function fallback(saved: RecordSet, error: unknown): RecordSet {
  return {
    ...saved,
    issues: [...new Set([...saved.issues, issueOf(error)])],
    retryAt: error instanceof DataError ? error.retryAt : undefined,
  }
}
