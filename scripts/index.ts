import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, posix } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { gunzipSync, gzipSync } from 'node:zlib'
import { isMap, isScalar, isSeq, LineCounter, parseAllDocuments, type YAMLMap } from 'yaml'
import type { LockIndex, Snapshot } from '../server/locks.ts'
import type { Source as Transport } from '../server/model.ts'
import { validRepo } from '../server/passport.ts'
import { exactVersion, isDigest, isPackageName, tarballUrl } from '../server/registry.ts'
import { loadSettings } from '../server/settings.ts'
import { publicSource } from '../server/source.ts'

type Source = Pick<Snapshot, 'repo' | 'ref' | 'path'>
type Pin = { name: string; version: string; integrity: string; line: number; endLine?: number }
type Scan = { snapshot: Snapshot; pins: Pin[] }

const manifest = new URL('../data/locks.sources.json', import.meta.url)
const output = new URL('../data/locks.json.gz', import.meta.url)
const staging = new URL('../.work/index/cache/', import.meta.url)
const exec = promisify(execFile)

export function validateSource({ repo, ref, path }: Source) {
  if (
    typeof repo !== 'string' ||
    !validRepo(repo) ||
    typeof ref !== 'string' ||
    !/^[\da-z@][\da-z@._/-]{0,150}$/i.test(ref) ||
    ref.includes('..') ||
    ref.includes('//') ||
    typeof path !== 'string' ||
    !/^(?:[\da-zA-Z_-][\w.-]*\/)*(?:pnpm-lock\.yaml|package-lock\.json)$/.test(path)
  ) {
    throw new Error('Invalid lockfile source')
  }
}

function nodes(map: unknown) {
  if (!isMap(map)) throw new Error('Missing dependency map')
  const entries = new Map<string, YAMLMap>()
  for (const { key, value } of map.items) {
    if (isScalar(key) && typeof key.value === 'string' && isMap(value)) entries.set(key.value, value)
  }
  return entries
}

function workspacePath(path: string) {
  return (
    path.length <= 4096 &&
    !/[\\:]/.test(path) &&
    path.split('/').every((part) => part && part !== '.' && part !== '..' && part !== 'node_modules')
  )
}

// Walk the resolved graph, starting from every workspace. Some real locks
// retain both metadata and snapshots for packages with no remaining importer.
function pnpmKeys(importers: unknown, snapshots: unknown) {
  const graph = nodes(snapshots)
  const queue = new Set<YAMLMap>()
  for (const [path, node] of nodes(importers)) if (path === '.' || workspacePath(path)) queue.add(node)
  const locked = new Set<string>()
  for (const node of queue) {
    for (const group of ['dependencies', 'devDependencies', 'optionalDependencies']) {
      const deps = node.get(group)
      if (!isMap(deps)) continue
      for (const { key, value } of deps.items) {
        if (!isScalar(key) || !isPackageName(key.value)) continue
        const ref = isMap(value) ? value.get('version') : isScalar(value) ? value.value : undefined
        if (typeof ref !== 'string') continue
        const direct = `${key.value}@${ref}`
        // An alias already includes the real registry name in its reference.
        const id = graph.has(direct) ? direct : ref
        const target = graph.get(id)
        if (!target || (id.includes('(') && !id.endsWith(')'))) continue
        queue.add(target)
        if (!id.includes('(patch_hash=')) locked.add(id.split('(', 1)[0])
      }
    }
  }
  return locked
}

// npm records installation locations. Follow the nearest matching location
// through hoisted or nested node_modules, never resolving a semver range.
function npmLocations(packages: YAMLMap) {
  const graph = nodes(packages)
  const root = graph.get('')
  if (!root || root.get('extraneous')) return new Set<string>()
  const roots = new Set([''])
  // An abandoned directory can remain in the packages map even after npm
  // removes its link. Only accept a declared workspace with a live root link.
  const config = root.get('workspaces')
  const patterns = isMap(config) ? config.get('packages') : config
  const linkTarget = (node: YAMLMap) => {
    const target = node.get('resolved')
    if (
      node.get('link') !== true ||
      node.get('extraneous') ||
      typeof target !== 'string' ||
      !workspacePath(target)
    )
      return
    const match = graph.get(target)
    if (match && !match.get('extraneous') && !match.get('link')) return target
  }
  if (isSeq(patterns)) {
    const globs = patterns.items.map((item) =>
      isScalar(item) && typeof item.value === 'string'
        ? item.value.replace(/^\.\//, '').replace(/\/$/, '')
        : '',
    )
    if (globs.every((g) => /^!?[a-zA-Z0-9_@.*/-]{1,256}$/.test(g))) {
      for (const [location, node] of graph) {
        if (!location.startsWith('node_modules/') || !isPackageName(location.slice(13))) continue
        const target = linkTarget(node)
        if (
          target &&
          globs.some((g) => !g.startsWith('!') && posix.matchesGlob(target, g)) &&
          !globs.some((g) => g.startsWith('!') && posix.matchesGlob(target, g.slice(1)))
        )
          roots.add(target)
      }
    }
  }
  const locked = new Set(roots)
  for (const path of locked) {
    const node = graph.get(path)
    for (const group of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
      if (group === 'devDependencies' && !roots.has(path)) continue
      const deps = node?.get(group)
      if (!isMap(deps)) continue
      for (const { key } of deps.items) {
        if (!isScalar(key) || !isPackageName(key.value)) continue
        const parent = path ? path.split('/') : []
        do {
          const location = [...parent, 'node_modules', key.value].join('/')
          const target = graph.get(location)
          if (parent.at(-1) !== 'node_modules' && target) {
            if (target.get('link')) {
              const linked = linkTarget(target)
              if (linked) locked.add(linked)
            } else if (!target.get('extraneous')) locked.add(location)
            break
          }
        } while (parent.pop() !== undefined)
      }
    }
  }
  return locked
}

// YAML's syntax tree supplies the real key offsets even for minified JSON,
// duplicate-looking text in comments and peer-suffixed pnpm snapshots.
export function readLock(path: string, text: string): Pin[] {
  const filename = path.split('/').at(-1)
  const npm = filename === 'package-lock.json'
  if (!npm && filename !== 'pnpm-lock.yaml') throw new Error('Unsupported lockfile path')
  if (npm) JSON.parse(text)
  const lineCounter = new LineCounter()
  // pnpm can prepend a separate boot document for config dependencies and
  // the package manager. Only the final project document is in scope.
  const docs = parseAllDocuments(text, { lineCounter, prettyErrors: false })
  const doc = docs.at(-1)
  if (!doc || docs.length > (npm ? 1 : 2) || docs.some((d) => d.errors.length || d.warnings.length)) {
    throw new Error('Ambiguous or invalid lockfile')
  }
  const format = doc.get('lockfileVersion')
  const packages = doc.get('packages')
  if (
    !isMap(packages) ||
    docs.some((d) => d.get('lockfileVersion') !== format) ||
    (npm ? format !== 2 && format !== 3 : format !== '9.0')
  ) {
    throw new Error('Unsupported lockfile format')
  }

  const locked = npm ? npmLocations(packages) : pnpmKeys(doc.get('importers'), doc.get('snapshots'))
  const patched = new Set<string>()
  if (!npm) {
    const settings = doc.get('settings')
    if (doc.has('settings') && !isMap(settings)) throw new Error('Invalid pnpm settings')
    if (isMap(settings) && settings.has('integrityTarget')) throw new Error('Unsupported pnpm hash target')
    const patches = doc.get('patchedDependencies')
    if (doc.has('patchedDependencies') && !isMap(patches)) throw new Error('Ambiguous pnpm patch')
    if (isMap(patches)) {
      for (const { key } of patches.items) {
        if (!isScalar(key) || typeof key.value !== 'string') throw new Error('Ambiguous pnpm patch')
        const delimiter = key.value.indexOf('@', 1)
        patched.add(delimiter < 0 ? key.value : key.value.slice(0, delimiter))
      }
    }
  }

  const pins = new Map<string, Pin>()
  for (const { key, value } of packages.items) {
    if (!isScalar(key) || typeof key.value !== 'string' || !key.range || !isMap(value)) continue
    const id = key.value
    if (!locked.has(id)) continue
    let name: string
    let version: string
    let digest: unknown
    if (npm) {
      const match = /^(?:[\w@.~-]+\/)*node_modules\/((?:@[\w.-]+\/)?[\w.~-]+)$/.exec(id)
      if (!match || id.split('/').some((part) => part === '.' || part === '..')) continue
      name = match[1]
      const v = value.get('version')
      if (typeof v !== 'string' || value.get('link') || value.get('inBundle')) continue
      if (value.get('resolved') !== tarballUrl(name, v)) continue
      version = v
      digest = value.get('integrity', true)
    } else {
      const split = id.lastIndexOf('@')
      if (split < 1) continue
      name = id.slice(0, split)
      version = id.slice(split + 1)
      if (patched.has(name) || value.has('version')) continue
      const source = value.get('resolution')
      if (
        !isMap(source) ||
        source.items.some(
          ({ key }) => !isScalar(key) || (key.value !== 'integrity' && key.value !== 'tarball'),
        )
      )
        continue
      if (source.has('tarball') && source.get('tarball') !== tarballUrl(name, version)) continue
      digest = source.get('integrity', true)
    }
    if (!isPackageName(name) || (value.has('name') && value.get('name') !== name)) continue
    if (!exactVersion(version) || !isScalar(digest) || !digest.range || !isDigest(digest.value)) continue
    const integrity = digest.value
    const artifact = `${name}@${version}:${integrity}`
    if (pins.has(artifact)) continue
    const line = lineCounter.linePos(key.range[0]).line
    const endLine = lineCounter.linePos(digest.range[1] - 1).line
    const pin: Pin = { name, version, integrity, line }
    if (endLine > line) pin.endLine = endLine
    pins.set(artifact, pin)
  }
  return [...pins.values()]
}

// Retry the entire clone in a fresh directory. The previous command may have
// left a partial repository. Never retry an explicit HTTP refusal or rate limit.
export async function retryGit<T>(run: () => Promise<T>, signal: AbortSignal) {
  signal.throwIfAborted()
  try {
    return await run()
  } catch (error) {
    signal.throwIfAborted()
    if (
      problem(error) !== 'Git fetch failed' ||
      !(error instanceof Error) ||
      !('stderr' in error) ||
      /\b4\d\d\b|rate limit|authentication|permission denied|not found|remote branch/i.test(
        String(error.stderr),
      )
    )
      throw error
    await delay(1500, undefined, { signal })
    return run()
  }
}

// A shallow, blobless bare clone gets commit metadata and trees. Request only
// the named blob from Git, without checking out or running any downstream code.
async function download(source: Source, signal: AbortSignal, revision?: string, checkLabel = false) {
  if (revision !== undefined && !/^[a-f0-9]{40}$/.test(revision)) throw new Error('Invalid commit ID')
  const cwd = await mkdtemp(join(tmpdir(), 'pr-passport-lock-'))
  const git = async (...args: string[]) => {
    signal.throwIfAborted()
    const run = exec(
      'git',
      [
        '-c',
        'credential.helper=',
        '-c',
        'http.followRedirects=false',
        '-c',
        'maintenance.auto=false',
        '-c',
        'http.lowSpeedLimit=1',
        '-c',
        'http.lowSpeedTime=30',
        ...args,
      ],
      {
        cwd,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
        maxBuffer: 8 * 1024 * 1024,
        encoding: 'buffer',
        windowsHide: true,
      },
    )
    // Git for Windows starts a launcher and a separate HTTPS helper. Killing
    // the launcher alone leaves the helper holding the temporary directory.
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(90_000)])
    const cancel = () => {
      const child = run.child
      if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
      if (process.platform === 'win32') {
        execFile('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, (error) => {
          if (error) child.kill()
        })
      } else child.kill()
    }
    deadline.addEventListener('abort', cancel, { once: true })
    try {
      const result = await run
      deadline.throwIfAborted()
      return result.stdout
    } finally {
      deadline.removeEventListener('abort', cancel)
    }
  }
  try {
    // A proof supplied by a reader may contain an invented tag. Resolve
    // named refs and require the same commit. HEAD only labels a dated pin.
    const target =
      revision && (!checkLabel || source.ref === 'HEAD')
        ? [`--revision=${revision}`]
        : source.ref === 'HEAD'
          ? []
          : [`--branch=${source.ref}`]
    await git(
      'clone',
      '--quiet',
      '--bare',
      '--filter=blob:none',
      '--no-tags',
      '--single-branch',
      '--depth=1',
      ...target,
      `https://github.com/${source.repo}.git`,
      '.',
    )
    const [sha, date] = (await git('log', '-1', '--format=%H %cI')).toString().trim().split(' ')
    if (!/^[a-f0-9]{40}$/.test(sha) || (revision && revision !== sha))
      throw new Error('Cannot resolve commit')
    const bytes = await git('cat-file', 'blob', `HEAD:${source.path}`)
    return { sha, committedAt: new Date(date).toISOString(), bytes }
  } finally {
    // Windows can retain a short-lived directory handle after Git exits.
    await rm(cwd, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 })
  }
}

function parse(source: Source, sha: string, committedAt: string, bytes: Buffer): Scan {
  const { repo, ref, path } = source
  const pins = readLock(path, new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  if (!pins.length) throw new Error('No eligible entries')
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const url = `https://github.com/${repo}/blob/${sha}/${path}`
  return { snapshot: { repo, ref, sha, path, committedAt, sha256, records: pins.length, url }, pins }
}

function checkpoint(source: Source, pin?: Snapshot) {
  const id = createHash('sha256')
    .update(JSON.stringify([source.repo, source.ref, source.path]))
    .digest('hex')
  return new URL(`${pin ? 'pinned-' : ''}${id}.json.gz`, staging)
}

async function replace(file: URL, contents: Buffer) {
  const temporary = new URL(`./locks-${randomUUID()}.tmp`, file)
  try {
    await writeFile(temporary, contents, { flag: 'wx' })
    await rename(temporary, file)
  } finally {
    await rm(temporary, { force: true })
  }
}

// In a long refresh a single inaccessible repo should not require fetching
// every successful snapshot again. Resume is explicit and re-parses the bytes.
export function restoreScan(source: Source, data: Buffer, pin?: Snapshot) {
  try {
    const saved = JSON.parse(gunzipSync(data, { maxOutputLength: 12 * 1024 * 1024 }).toString())
    const age = Date.now() - saved.fetchedAt
    if (
      !(age >= 0 && age < 24 * 60 * 60 * 1000) ||
      (pin &&
        (saved.sha !== pin.sha || saved.sha256 !== pin.sha256 || saved.committedAt !== pin.committedAt)) ||
      !/^[a-f0-9]{40}$/.test(saved.sha) ||
      new Date(saved.committedAt).toISOString() !== saved.committedAt
    )
      return
    const result = parse(source, saved.sha, saved.committedAt, Buffer.from(saved.base64, 'base64'))
    if (result.snapshot.sha256 === saved.sha256) return result
  } catch {
    // A missing or damaged local checkpoint can always be fetched again.
    return
  }
}

// Optional second transport for pinned audits on hosts without Git access.
// Never trust a URL from the saved index. Both requests bind to the same SHA.
export async function downloadPin(pin: Snapshot, api: Transport) {
  validateSource(pin)
  if (!/^[a-f0-9]{40}$/.test(pin.sha)) throw new Error('Invalid commit ID')
  const base = `https://api.github.com/repos/${pin.repo}`
  const commit = await api.json<{ sha: string; committer: { date: string } }>(
    `${base}/git/commits/${pin.sha}`,
  )
  if (commit?.sha !== pin.sha || !commit.committer?.date) throw new Error('Cannot resolve commit')
  const committedAt = new Date(commit.committer.date).toISOString()
  if (committedAt !== pin.committedAt) throw new Error('Commit timestamp mismatch')
  const bytes = Buffer.from(await api.bytes(`${base}/contents/${pin.path}?ref=${pin.sha}`))
  return { sha: commit.sha, committedAt, bytes }
}

async function scan(
  source: Source,
  signal: AbortSignal,
  resume: boolean,
  pin?: Snapshot,
  api?: Transport,
): Promise<Scan> {
  const file = checkpoint(source, pin)
  if (resume) {
    const data = await readFile(file).catch(() => undefined)
    const cached = data && restoreScan(source, data, pin)
    if (cached) return cached
  }
  if (pin && !/^[a-f0-9]{40}$/.test(pin.sha)) throw new Error('Invalid commit ID')
  const { sha, committedAt, bytes } =
    api && pin
      ? await downloadPin(pin, api)
      : await retryGit(() => download(source, signal, pin?.sha), signal)
  const result = parse(source, sha, committedAt, bytes)
  if (pin && result.snapshot.sha256 !== pin.sha256) throw new Error('Lockfile digest mismatch')
  const saved = {
    sha,
    committedAt,
    fetchedAt: Date.now(),
    sha256: result.snapshot.sha256,
    base64: bytes.toString('base64'),
  }
  await mkdir(staging, { recursive: true })
  await replace(file, gzipSync(JSON.stringify(saved)))
  return result
}

export async function fetchSnapshot(
  source: Source & { sha: string },
  signal: AbortSignal,
  checkLabel = false,
) {
  validateSource(source)
  if (typeof source.sha !== 'string' || !/^[a-f0-9]{40}$/.test(source.sha))
    throw new Error('Invalid commit ID')
  const { sha, committedAt, bytes } = await retryGit(
    () => download(source, signal, source.sha, checkLabel),
    signal,
  )
  return parse(source, sha, committedAt, bytes)
}

export function build(scans: Scan[], updatedAt: string, base?: LockIndex): LockIndex {
  const packages: LockIndex['packages'] = Object.assign(Object.create(null), structuredClone(base?.packages))
  const prior = base?.snapshots ?? []
  const snapshots = prior.concat(scans.map((s) => s.snapshot))
  const unique = new Set(snapshots.map((s) => s.url.toLowerCase()))
  if (!scans.length || unique.size !== snapshots.length) throw new Error('Empty or duplicate sources')
  scans.forEach(({ pins }, offset) => {
    const i = prior.length + offset
    for (const { name, version, integrity, line, endLine } of pins) {
      packages[name] ??= Object.create(null)
      packages[name][version] ??= []
      const artifacts = packages[name][version]
      let artifact = artifacts.find((item) => item.integrity === integrity)
      if (!artifact) {
        artifact = { integrity, hits: [] }
        artifacts.push(artifact)
      }
      artifact.hits.push(endLine ? [i, line, endLine] : [i, line])
    }
  })
  return { updatedAt, snapshots, packages }
}

function problem(error: unknown) {
  if (!(error instanceof Error)) return 'Indexing failed'
  // Never echo Git stderr. Transport diagnostics can contain credential URLs.
  if (!('cmd' in error)) return error.message
  if ('code' in error && error.code === 'ENOENT') return 'Git executable not found'
  if ('killed' in error && error.killed) return 'Git timeout or output limit exceeded'
  if ('stderr' in error && /unknown option.*revision/.test(String(error.stderr)))
    return 'Verification requires Git 2.49+'
  if ('stderr' in error && /path .* does not exist/.test(String(error.stderr)))
    return 'Lockfile missing at revision'
  return 'Git fetch failed'
}

async function main(signal: AbortSignal) {
  const flags = process.argv.slice(2)
  if (
    new Set(flags).size !== flags.length ||
    flags.some((f) => !['--verify', '--extend', '--resume', '--api'].includes(f)) ||
    (flags.includes('--verify') && flags.includes('--extend')) ||
    (flags.includes('--api') && !flags.includes('--verify'))
  ) {
    throw new Error('Usage: node scripts/index.ts [--verify [--api] | --extend] [--resume]')
  }
  if (flags.includes('--api')) loadSettings()
  const api = flags.includes('--api') ? publicSource(signal, () => [], process.env.GITHUB_TOKEN) : undefined
  const extend = flags.includes('--extend')
  const saved: LockIndex | undefined =
    flags.includes('--verify') || extend
      ? JSON.parse(gunzipSync(await readFile(output), { maxOutputLength: 64 * 1024 * 1024 }).toString())
      : undefined
  const sources: Source[] = JSON.parse(await readFile(manifest, 'utf8'))
  sources.forEach(validateSource)
  if (
    saved &&
    ((extend ? saved.snapshots.length >= sources.length : saved.snapshots.length !== sources.length) ||
      saved.snapshots.some(
        ({ repo, ref, path }, i) =>
          sources[i].repo !== repo || sources[i].ref !== ref || sources[i].path !== path,
      ))
  )
    throw new Error('Manifest has changed')
  // Extending a previously audited sample must not move an existing HEAD or
  // reorder snapshot IDs. Verification still checks every pin from scratch.
  if (extend) sources.splice(0, saved?.snapshots.length)
  const previous = extend ? undefined : saved
  const scans: Scan[] = []
  let next = 0
  let failed = 0
  async function worker() {
    while (!signal.aborted && next < sources.length) {
      const i = next++
      const source = sources[i]
      const { repo, ref } = source
      const label = `[${i + 1}/${sources.length}] ${repo} ${ref}`
      try {
        const result = await scan(source, signal, flags.includes('--resume'), previous?.snapshots[i], api)
        scans[i] = result
        console.log(label, result.snapshot.sha.slice(0, 10), result.pins.length)
      } catch (error) {
        failed++
        if (!signal.aborted) console.error(label, problem(error))
      }
    }
  }
  // Keep REST requests serial to avoid bursts on a shared account.
  if (api) await worker()
  else await Promise.all([worker(), worker()])
  signal.throwIfAborted()
  if (failed) throw new Error(`${failed} source(s) failed. Existing index unchanged.`)
  const index = build(scans, previous?.updatedAt ?? new Date().toISOString(), extend ? saved : undefined)
  const json = JSON.stringify(index)
  if (previous) {
    if (json !== JSON.stringify(previous)) throw new Error('Index entries differ from pinned lockfiles')
    console.log('Verified against the original lockfiles.')
  } else {
    await replace(output, gzipSync(json, { level: 9 }))
    console.log('Wrote', index.snapshots.length, 'snapshots to data/locks.json.gz')
  }
  await Promise.all(
    sources.map((source, i) => rm(checkpoint(source, previous?.snapshots[i]), { force: true })),
  )
}

if (import.meta.main) {
  const controller = new AbortController()
  const cancel = () => controller.abort(new Error('Indexing interrupted'))
  process.once('SIGINT', cancel)
  process.once('SIGTERM', cancel)
  try {
    await main(controller.signal)
  } catch (error) {
    console.error(problem(error))
    process.exitCode = 1
  }
}
