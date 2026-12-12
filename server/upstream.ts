import { publishedFiles } from './artifact.ts'
import { equalBytes } from './bytes.ts'
import { blobId, retainedLine } from './changes.ts'
import {
  type Contribution,
  DataError,
  type Issue,
  interruptedIssues,
  type PackageEvidence,
  type Release,
  type Source,
  type Stage,
} from './model.ts'
import { validRepo } from './passport.ts'
import { exactVersion, isDigest, isPackageName, tarballUrl } from './registry.ts'

const github = 'https://api.github.com/repos/'
const registry = 'https://registry.npmjs.org/'
const sourceFile = /\.(?:[cm]?[jt]sx?|vue|svelte|css|scss|less)$/i
const excluded =
  /(?:^|\/)(?:__tests__|__fixtures__|tests?|specs?|fixtures?|examples?|docs?|benchmarks?|node_modules)(?:[./]|$)|\.(?:test|spec|min)\./i
type Notify = (stage: Stage, detail: string) => void

interface Pull {
  number: number
  title: string
  user?: { login: string }
  base: { repo: { full_name: string; private: boolean } }
  state: 'open' | 'closed'
  merged: boolean
  merged_at: string
  merge_commit_sha: string
  changed_files: number
}
interface File {
  filename: string
  sha: string
  status: string
  patch: string
}
interface Commit {
  sha: string
  parents: { sha: string }[]
  files: File[]
}
interface Comparison {
  merge_base_commit: { sha: string }
  base_commit: { sha: string }
  status: string
  behind_by: number
  ahead_by: number
}
interface Manifest {
  name: string
  private?: boolean
}
interface Version {
  name: string
  version: string
  repository?: string | { url: string; directory?: string }
  gitHead?: string
  dist?: { integrity: string; tarball: string }
}
interface Packument {
  name: string
  versions: Record<string, Version>
  time: Record<string, string>
}
interface Check {
  source: Source
  repo: string
  merge: string
  parent: string
  manifests: Map<string, Manifest | null>
  notify: Notify
  issues: Issue[]
}
interface Group {
  pkg: PackageEvidence
  files: File[]
}
type Selection = { name: string; version: string; archiveMember: string }

function issue(error: unknown) {
  // Cancellation and programming errors must propagate to the caller.
  if (!(error instanceof DataError)) throw error
  return error.code
}

function raw(repo: string, sha: string, file: string) {
  return `https://raw.githubusercontent.com/${repo}/${sha}/${file}`
}

function isHash(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{40}$/.test(value)
}

function validDate(value: string) {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 19) === value.slice(0, 19)
  )
}

function eligible(file: File) {
  const path = file?.filename
  return (
    typeof path === 'string' &&
    /^[\w@+./-]{1,320}$/.test(path) &&
    !path.split('/').some((part) => !part || part === '.' || part === '..') &&
    sourceFile.test(path) &&
    !excluded.test(path) &&
    (file.status === 'added' || file.status === 'modified') &&
    isHash(file.sha) &&
    typeof file.patch === 'string' &&
    /^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/.test(file.patch) &&
    /\n[+-]/.test(file.patch)
  )
}

function changedLine(patch: string) {
  let line = 0
  for (const row of patch.split('\n')) {
    const start = /^@@ -[\d,]+ \+(\d+)/.exec(row)
    if (start) line = Number(start[1])
    else if (row.startsWith(' ')) line++
    else if (row.startsWith('+') && line > 0) return line
  }
}

async function nearest(check: Check, sha: string, file: string) {
  const dir = file.split('/').slice(0, -1)
  for (let depth = 0; depth < 7; depth++) {
    const url = raw(check.repo, sha, [...dir, 'package.json'].join('/'))
    if (!check.manifests.has(url)) {
      try {
        const data = await check.source.json<Manifest>(url)
        if (!data || typeof data !== 'object') throw new DataError('invalid')
        check.manifests.set(url, data)
      } catch (error) {
        if (issue(error) !== 'not-found') throw error
        check.manifests.set(url, null)
      }
    }
    const manifest = check.manifests.get(url)
    if (manifest) {
      // A private, unnamed or malformed workspace is a boundary, too.
      const { name } = manifest
      if (manifest.private || !isPackageName(name)) throw new DataError('no-package')
      return { name, directory: dir.join('/') }
    }
    if (!dir.length) throw new DataError('no-package')
    dir.pop()
  }
  throw new DataError('limited')
}

export function sameRepo(repository: Version['repository'], repo: string, directory: string) {
  const url = typeof repository === 'string' ? repository : repository?.url
  const path = typeof repository === 'object' && repository?.directory
  if (path && (typeof path !== 'string' || path.replace(/^\.(?:\/|$)/, '').replace(/\/$/, '') !== directory))
    return false
  if (typeof url !== 'string') return false
  const slug = url
    .replace(/^(?:(?:git\+)?(?:https?|ssh|git):\/\/(?:git@)?github\.com\/|git@github\.com:|github:)/i, '')
    .replace(/\/$/, '')
    .replace(/\.git$/i, '')
  return slug.toLowerCase() === repo.toLowerCase()
}

async function ancestry(check: Check, head: string) {
  if (head === check.merge) return
  const url = `${github + check.repo}/compare/${check.merge}...${head}?per_page=1`
  const data = await check.source.json<Comparison>(url)
  if (data?.base_commit?.sha !== check.merge || !isHash(data.merge_base_commit?.sha))
    throw new DataError('invalid')
  if (
    data.status !== 'ahead' ||
    data.behind_by !== 0 ||
    !Number.isSafeInteger(data.ahead_by) ||
    data.ahead_by < 1 ||
    data.merge_base_commit.sha !== check.merge
  )
    throw new DataError('unrelated')
}

async function matchFile(check: Check, pkg: PackageEvidence, head: string, file: File, packed: Uint8Array) {
  const where = await nearest(check, head, file.filename)
  if (where.name !== pkg.name || where.directory !== pkg.directory) throw new DataError('unrelated')
  const bytes = (sha: string) => check.source.bytes(raw(check.repo, sha, file.filename))
  const published = await bytes(head)
  if (!equalBytes(published, packed)) throw new DataError('mismatch')
  const fileBlob = await blobId(published)
  if (fileBlob === file.sha) return { fileBlob, method: 'exact' as const, line: changedLine(file.patch) }
  if (file.status !== 'modified') throw new DataError('mismatch')
  const before = await bytes(check.parent)
  if (equalBytes(published, before)) throw new DataError('reverted')
  if (!/\.[cm]?js$/i.test(file.filename)) throw new DataError('mismatch')
  const merged = await bytes(check.merge)
  if ((await blobId(merged)) !== file.sha) throw new DataError('mismatch')
  return { fileBlob, method: 'tokens' as const, line: retainedLine(before, merged, published) }
}

async function verify(check: Check, group: Group, entry: Version, publishedAt: string): Promise<Release> {
  const { pkg, files } = group
  const { version, gitHead, dist } = entry
  check.notify('release', `${pkg.name}@${version}`)
  if (entry.repository && !sameRepo(entry.repository, check.repo, pkg.directory))
    throw new DataError('unrelated')
  if (!isHash(gitHead)) throw new DataError('no-head')
  if (!entry.repository) throw new DataError('no-repository')
  const tarball = tarballUrl(pkg.name, version)
  if (!dist || dist.tarball !== tarball || !isDigest(dist.integrity)) throw new DataError('invalid')
  check.notify('artifact', `${pkg.name}@${version}`)
  const archive = await publishedFiles(
    await check.source.bytes(tarball),
    pkg.name,
    version,
    dist.integrity,
    check.source.signal,
  )
  // Once a representative file has been proven, the evidence for all further
  // releases in this row must refer to that same repo-relative file.
  let failure: Issue = 'unpacked'
  let incomplete: Issue | undefined
  for (const file of files) {
    if (pkg.releases.length && file.filename !== pkg.file) continue
    const packed = archive.get(file.filename.slice(pkg.directory ? pkg.directory.length + 1 : 0))
    if (!packed) continue
    let evidence: Pick<Release, 'fileBlob' | 'method' | 'line'>
    try {
      evidence = await matchFile(check, pkg, gitHead, file, packed)
    } catch (error) {
      failure = issue(error)
      if (failure === 'timeout' || failure === 'rate-limit') throw error
      if (interruptedIssues.includes(failure)) incomplete ??= failure
      continue
    }
    await ancestry(check, gitHead)
    pkg.file = file.filename
    pkg.mergeBlob = file.sha
    return { version, publishedAt, gitHead, tarball, integrity: dist.integrity, ...evidence }
  }
  throw new DataError(incomplete ?? failure)
}

async function releases(check: Check, group: Group, mergedAt: string, budget: number, selection?: Selection) {
  const { pkg } = group
  const meta = await check.source.json<Packument>(registry + pkg.name.replace('/', '%2f'))
  if (meta?.name !== pkg.name || !meta.versions || !meta.time) throw new DataError('invalid')
  await check.source.prepare?.(pkg.name)
  const indexed = new Map(check.source.versions(pkg.name).map((v, index) => [v, index]))
  const available: string[] = []
  let incomplete = false
  const merged = Date.parse(mergedAt)
  for (const [v, entry] of Object.entries(meta.versions)) {
    if (selection && v !== selection.version) continue
    if (!exactVersion(v) || !validDate(meta.time[v]) || entry?.name !== pkg.name || entry.version !== v) {
      incomplete = true
      continue
    }
    if (Date.parse(meta.time[v]) >= merged) available.push(v)
  }
  if (!available.length) throw new DataError(incomplete ? 'invalid' : 'no-release')
  const rank = (v: string) => indexed.get(v) ?? indexed.size + Number(v.includes('-'))
  const chronological = (a: string, b: string) => Date.parse(meta.time[a]) - Date.parse(meta.time[b])
  available.sort((a, b) => rank(a) - rank(b) || chronological(a, b))
  const selected = available.slice(0, budget)
  if (available.length > budget) {
    check.issues.push('limited')
    // Popular recent versions may all postdate a rewrite of an old contribution.
    const early = available.filter((v) => indexed.has(v) && !v.includes('-')).sort(chronological)[0]
    if (early && !selected.includes(early)) selected[budget - 1] = early
  }
  for (const version of selected) {
    try {
      pkg.releases.push(await verify(check, group, meta.versions[version], meta.time[version]))
    } catch (error) {
      const code = issue(error)
      if (!['unrelated', 'reverted', 'mismatch', 'invalid'].includes(code)) {
        pkg.candidates ??= []
        pkg.candidates.push(version)
      }
      if (code === 'rate-limit' || code === 'timeout') throw error
      check.issues.push(code)
    }
  }
}

async function investigate(
  source: Source,
  pull: Pull,
  result: Contribution,
  notify: Notify,
  selection?: Selection,
) {
  const { repo, number, issues } = result
  const base = github + repo
  const files = await source.json<File[]>(`${base}/pulls/${number}/files?per_page=100`)
  if (!Array.isArray(files)) throw new DataError('invalid')
  if (pull.changed_files > files.length) issues.push('limited')
  const candidates = files.filter(eligible)
  if (!candidates.length) throw new DataError('no-source')
  const merge = pull.merge_commit_sha
  const commit = await source.json<Commit>(`${base}/commits/${merge}?per_page=100`)
  const parent = commit?.parents?.[0]?.sha
  if (commit?.sha !== merge || !isHash(parent) || !Array.isArray(commit.files)) throw new DataError('invalid')
  // GitHub may return a merge commit, a squash or the tip of a rebase.
  // Matching both patches avoids assigning unrelated conflict resolutions.
  const matched = candidates.filter((file) =>
    commit.files.some(
      (other) =>
        file.filename === other?.filename &&
        file.sha === other.sha &&
        file.status === other.status &&
        file.patch === other.patch,
    ),
  )
  if (!matched.length) throw new DataError('mismatch')
  if (matched.length !== candidates.length || matched.length > 4) issues.push('limited')
  const check: Check = { source, repo, merge, parent, manifests: new Map(), notify, issues }
  const groups = new Map<string, Group>()
  for (const file of matched.slice(0, 4)) {
    notify('package', file.filename)
    try {
      const where = await nearest(check, merge, file.filename)
      // Filter before applying the package budget. A previously unavailable
      // sibling workspace must not push the exported file out of a replay.
      if (selection) {
        const member = file.filename.slice(where.directory ? where.directory.length + 1 : 0)
        if (where.name !== selection.name || `package/${member}` !== selection.archiveMember) continue
      }
      const previous = groups.get(where.directory)
      if (previous) previous.files.push(file)
      else if (groups.size < 2) {
        const pkg = { ...where, file: file.filename, mergeBlob: file.sha, releases: [] }
        groups.set(where.directory, { pkg, files: [file] })
        result.packages.push(pkg)
      } else issues.push('limited')
    } catch (error) {
      const code = issue(error)
      if (code === 'rate-limit' || code === 'timeout') throw error
      issues.push(code)
    }
  }
  for (const group of groups.values()) {
    try {
      await releases(check, group, pull.merged_at, 4 / groups.size, selection)
    } catch (error) {
      const code = issue(error)
      if (code === 'rate-limit' || code === 'timeout') throw error
      issues.push(code)
    }
  }
}

export async function inspect(
  source: Source,
  repo: string,
  number: number,
  notify: Notify,
  selection?: Selection,
): Promise<Contribution> {
  if (!validRepo(repo) || !Number.isSafeInteger(number) || number <= 0) throw new DataError('invalid')
  notify('pull', `${repo}#${number}`)
  const pull = await source.json<Pull>(`${github + repo}/pulls/${number}`)
  const upstream = pull?.base?.repo
  if (upstream?.private !== false) throw new DataError('not-found')
  if (
    pull.number !== number ||
    typeof pull.title !== 'string' ||
    typeof upstream.full_name !== 'string' ||
    !validRepo(upstream.full_name) ||
    !['open', 'closed'].includes(pull.state) ||
    typeof pull.user?.login !== 'string' ||
    !pull.user.login ||
    pull.user.login === 'ghost'
  )
    throw new DataError('invalid')
  const result: Contribution = {
    repo: upstream.full_name,
    number,
    title: pull.title,
    author: pull.user.login,
    state: pull.state,
    packages: [],
    issues: [],
  }
  if (pull.merged !== true || !validDate(pull.merged_at) || pull.state !== 'closed') {
    result.issues.push(pull.merged === false ? 'unmerged' : 'invalid')
    return result
  }
  result.state = 'merged'
  result.mergedAt = pull.merged_at
  if (!isHash(pull.merge_commit_sha)) {
    result.issues.push('no-head')
    return result
  }
  result.mergeSha = pull.merge_commit_sha
  try {
    await investigate(source, pull, result, notify, selection)
  } catch (error) {
    result.issues.push(issue(error))
    if (error instanceof DataError && error.retryAt) result.retryAt = error.retryAt
  }
  result.issues = [...new Set(result.issues)]
  return result
}
