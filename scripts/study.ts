import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { analyze, batchSize, discover, interrupted, materialize, selectPulls } from '../server/analyze.ts'
import { coverage, lookup, versions } from '../server/locks.ts'
import { DataError, type Source } from '../server/model.ts'
import { issueOf, type RecordSet, stats } from '../server/passport.ts'
import { isDigest, tarballUrl } from '../server/registry.ts'
import { examples } from '../server/service.ts'
import { publicSource } from '../server/source.ts'
import { inspect, sameRepo } from '../server/upstream.ts'

// A deliberately selected diagnostic sample, including the four featured authors.
const logins = [
  'antfu',
  'ljharb',
  'sindresorhus',
  'Rich-Harris',
  'wooorm',
  'isaacs',
  'yyx990803',
  'Fuzzyma',
  'developit',
  'sokra',
  'calvintwr',
  'gtm-nayan',
  'llimllib',
  'CommanderRoot',
  'alexeyraspopov',
  'zkochan',
  'nicolo-ribaudo',
  'bluwy',
  'evanw',
  'kentcdodds',
]
const flags = process.argv.slice(2)
if (flags.some((f) => !['--resume', '--candidates', '--offline', '--probe'].includes(f)))
  throw new Error('Usage: node scripts/study.ts [--resume] [--probe] [--candidates | --offline]')
const probe = flags.includes('--probe')
const offline = flags.includes('--offline')
const cachedGit = offline || flags.includes('--candidates')
const dir = '.work/study/'
mkdirSync(dir, { recursive: true })
let nextSearch = 0

type Pull = NonNullable<RecordSet['recent']>[number]
const key = (p: Pick<Pull, 'repo' | 'number'>) => `${p.repo.toLowerCase()}#${p.number}`
const name = (p: Pull) => p.repo.split('/')[1].toLowerCase()
const controls = new Set(examples.filter((e) => stats(e).projects).map((e) => key(e.pulls[0])))
const merged = new Map<string, number>()

function sourceFor(signal: AbortSignal): Source {
  const network = publicSource(signal, versions, process.env.GITHUB_TOKEN)
  async function bytes(input: string, metadata = false) {
    const url = new URL(input)
    const file = dir + createHash('sha256').update(url.href).digest('hex')
    const stat = statSync(file, { throwIfNoEntry: false })
    if (stat && (cachedGit || (flags.includes('--resume') && Date.now() - stat.mtimeMs < 86400000)))
      return readFileSync(file)
    if (offline || (cachedGit && !metadata)) throw new DataError('unavailable')
    if (url.pathname === '/search/issues') {
      await sleep(Math.max(0, nextSearch - Date.now()), undefined, { signal })
      nextSearch = Date.now() + 6600
    }
    const value = await network.bytes(input)
    writeFileSync(file, value)
    return value
  }
  return {
    signal,
    versions,
    bytes,
    async json<T>(url: string): Promise<T> {
      const data = JSON.parse(
        new TextDecoder().decode(await bytes(url, url.startsWith('https://registry.npmjs.org/'))),
      )
      if (new URL(url).pathname === '/search/issues')
        for (const item of data.items) {
          const repo = item.repository_url.replace('https://api.github.com/repos/', '')
          merged.set(key({ repo, number: item.number }), Date.parse(item.pull_request?.merged_at))
        }
      return data
    },
  }
}

// Baseline before the title-aware strategy. Only the current selection gets a full scan.
function baseline(recent: Pull[]) {
  const indexed = (p: Pull) => Number(versions(name(p)).length > 0)
  const preferred = recent
    .filter((p, i) => recent.findIndex((q) => q.repo === p.repo) === i)
    .sort((a, b) => indexed(b) - indexed(a))
  return [...new Set([...preferred, ...recent])].slice(0, batchSize)
}

interface Metadata {
  name: string
  time: Record<string, string>
  versions: Record<
    string,
    {
      name: string
      version: string
      gitHead?: string
      repository?: string | { url: string; directory?: string }
      dist?: { integrity: string; tarball: string }
    }
  >
}

// This screen tests discovery only. No PR patch, source file or archive is
// compared here, so a candidate never enters the verified route totals.
async function candidate(p: Pull, source: Source) {
  const pkg = name(p)
  const indexed = versions(pkg)
  if (!indexed.length) return 'outside-index'
  const at = merged.get(key(p))
  if (!at) return 'unknown'
  try {
    const meta = await source.json<Metadata>(`https://registry.npmjs.org/${pkg}`)
    if (meta.name !== pkg) return 'unknown'
    let overlap = false
    for (const version of indexed) {
      const release = meta.versions[version]
      const date = Date.parse(meta.time[version])
      const digest = release?.dist?.integrity
      const repo = release?.repository
      const directory = (typeof repo === 'object' && repo?.directory) || ''
      if (
        !(date >= at) ||
        release?.name !== pkg ||
        release.version !== version ||
        !sameRepo(repo, p.repo, directory) ||
        !isDigest(digest) ||
        release.dist?.tarball !== tarballUrl(pkg, version)
      )
        continue
      if (
        lookup(pkg, version).some(
          (l) =>
            l.repo.toLowerCase() !== p.repo.toLowerCase() &&
            l.integrity === digest &&
            l.committedAt &&
            Date.parse(l.committedAt) >= date,
        )
      ) {
        overlap = true
        if (/^[0-9a-f]{40}$/.test(release.gitHead ?? '')) return 'candidate'
      }
    }
    return overlap ? 'candidate-no-head' : 'no-overlap'
  } catch {
    return 'unknown'
  }
}

// A lower bound for installations without a token. Count a saved
// control only if its author and PR are in this profile's current selection.
// Inspect every other metadata candidate with the same engine as a direct PR lookup.
async function probeProfile(source: Source, login: string): Promise<RecordSet> {
  const { author, recent } = await discover(source, login, () => {})
  const result: RecordSet = { author, recent, checkedAt: new Date().toISOString(), pulls: [], issues: [] }
  const selection = selectPulls(recent, source)
  for (const p of selection) {
    if (!(await candidate(p, source)).startsWith('candidate')) continue
    const saved = examples.find((report) => report.author === author && key(p) === key(report.pulls[0]))
    try {
      const pull = saved?.pulls[0] ?? (await inspect(source, p.repo, p.number, () => {}))
      if (pull.author !== author || pull.state !== 'merged') throw new DataError('invalid')
      result.pulls.push(pull)
      if (pull.issues.includes('rate-limit') || pull.issues.includes('timeout')) {
        result.issues.push(...pull.issues.filter((i) => i === 'rate-limit' || i === 'timeout'))
        result.retryAt = pull.retryAt
        break
      }
    } catch (error) {
      if (!(error instanceof DataError)) throw error
      result.issues.push(error.code)
      if (error.code === 'rate-limit' || error.code === 'timeout') {
        result.retryAt = error.retryAt
        break
      }
    }
  }
  return result
}

async function collect() {
  const outcomes = []
  for (const login of logins) {
    const target = { kind: 'user', login } as const
    try {
      const source = sourceFor(AbortSignal.timeout(180000))
      const result = probe
        ? await probeProfile(source, login)
        : await analyze(target, source, inspect, () => {})
      const report = materialize(target, result, coverage, lookup)
      const recent = result.recent ?? []
      const before = baseline(recent)
      const after = selectPulls(recent, source)
      const candidates = new Map<string, Awaited<ReturnType<typeof candidate>>>()
      for (const p of new Set([...before, ...after])) candidates.set(key(p), await candidate(p, source))
      const score = (selection: Pull[]) => ({
        selected: selection.length,
        controls: selection.filter((p) => controls.has(key(p))).length,
        candidates: selection.filter((p) => candidates.get(key(p))?.startsWith('candidate')).length,
        withHead: selection.filter((p) => candidates.get(key(p)) === 'candidate').length,
        unknown: selection.filter((p) => candidates.get(key(p)) === 'unknown').length,
      })
      const { projects } = stats(report)
      const row = {
        login,
        recent: recent.length,
        availableControls: recent.filter((p) => controls.has(key(p))).length,
        before: score(before),
        after: score(after),
        baseline: before.map((p) => ({ id: key(p), screen: candidates.get(key(p)) })),
        selected: after.map((p) => ({ id: key(p), screen: candidates.get(key(p)) })),
        inspected: result.pulls.map((p, index) => ({
          id: key(p),
          issues: p.issues,
          matched: report.routes.some((r) => r.pull === index && r.locks.length),
        })),
        verifiedProjects: !result.pulls.length || (interrupted(result) && !projects) ? null : projects,
        interrupted: interrupted(result),
        issues: result.issues,
        retryAt: result.retryAt,
      }
      outcomes.push(row)
      console.log(login, row.before, row.after, row.verifiedProjects, row.issues)
      if (result.issues.includes('rate-limit')) break
    } catch (error) {
      console.error(login, issueOf(error), error instanceof DataError ? error.retryAt : '')
      if (issueOf(error) === 'rate-limit') break
    }
  }
  return outcomes
}
const outcomes = await collect()
const mode = (probe ? 'probe-' : '') + (offline ? 'offline' : cachedGit ? 'candidates' : 'live')
function totals(side: 'before' | 'after') {
  return {
    controls: outcomes.reduce((n, r) => n + r[side].controls, 0),
    selected: outcomes.reduce((n, r) => n + r[side].selected, 0),
    candidatePRs: outcomes.reduce((n, r) => n + r[side].candidates, 0),
    withHead: outcomes.reduce((n, r) => n + r[side].withHead, 0),
    candidateProfiles: outcomes.filter((r) => r[side].candidates).length,
    unknown: outcomes.reduce((n, r) => n + r[side].unknown, 0),
  }
}

const summary = {
  profiles: outcomes.length,
  eligible: outcomes.reduce((n, r) => n + r.recent, 0),
  availableControls: outcomes.reduce((n, r) => n + r.availableControls, 0),
  before: totals('before'),
  after: totals('after'),
  inspectedPRs: outcomes.reduce((n, r) => n + r.inspected.length, 0),
  verifiedPRs: outcomes.reduce((n, r) => n + r.inspected.filter((p) => p.matched).length, 0),
  inspectedProfiles: outcomes.filter((r) => r.inspected.length).length,
  verifiedProfiles: outcomes.filter((r) => r.verifiedProjects).length,
  interruptedProfiles: outcomes.filter((r) => r.interrupted).length,
}
console.log(summary)
writeFileSync(`${dir}${mode}.json`, `${JSON.stringify({ coverage, summary, outcomes }, null, 2)}\n`)
if (outcomes.length !== logins.length || outcomes.some((row) => row.issues.includes('rate-limit'))) {
  console.error('Incomplete cohort. Rerun with --resume after the rate limit resets.')
  process.exitCode = 1
}
