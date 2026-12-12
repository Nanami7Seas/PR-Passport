import { readBytes } from './bytes.ts'
import { DataError, type Source } from './model.ts'

const allowed = new Set(['api.github.com', 'registry.npmjs.org', 'raw.githubusercontent.com'])
const mib = 1024 * 1024
const cache = new Map<string, { expires: number; bytes: Uint8Array }>()
const utf8 = new TextDecoder('utf-8', { ignoreBOM: true })
// A server process uses one configured GitHub identity. Search has a
// separate allowance, but secondary limits apply to both resources.
type Budget = { core?: number; search?: number; secondary?: number }
type Report = (remaining: number, resetAt?: string) => void
const sharedBudget: Budget = {}
let size = 0

function forget(url: string) {
  const old = cache.get(url)
  if (old) size -= old.bytes.length
  cache.delete(url)
}

function save(url: string, bytes: Uint8Array) {
  // FIFO with a hard memory bound. Keep authenticated GitHub responses out of the shared cache.
  if (bytes.length > 6 * mib) return
  forget(url)
  cache.set(url, { bytes, expires: Date.now() + 10 * 60 * 1000 })
  size += bytes.length
  for (const key of cache.keys()) {
    if (size <= 48 * mib && cache.size <= 500) break
    forget(key)
  }
}

export function browserSource(
  signal: AbortSignal,
  versions: Source['versions'],
  report: Report,
  fresh = false,
  request: typeof fetch = fetch,
): Source {
  return transport(signal, versions, request, fresh, request === fetch ? sharedBudget : {}, { report })
}

export function publicSource(
  signal: AbortSignal,
  versions: Source['versions'],
  token?: string,
  request: typeof fetch = fetch,
  fresh = false,
  budget: Budget = request === fetch ? sharedBudget : {},
): Source {
  return transport(signal, versions, request, fresh, budget, { token })
}

function transport(
  signal: AbortSignal,
  versions: Source['versions'],
  request: typeof fetch,
  fresh: boolean,
  budget: Budget,
  client: { token?: string } | { report: Report },
): Source {
  const browser = 'report' in client
  const token = browser ? undefined : client.token
  async function bytes(input: string, redirects = 0, attempt = 0): Promise<Uint8Array> {
    if (signal.aborted) throw signal.reason
    const u = new URL(input)
    if (
      u.protocol !== 'https:' ||
      !allowed.has(u.host) ||
      u.username ||
      u.password ||
      u.port ||
      redirects > 3
    )
      throw new DataError('invalid')
    const api = u.host === 'api.github.com'
    if (api && !/^\/(?:repos\/|repositories\/|users\/|search\/issues$)/.test(u.pathname))
      throw new DataError('invalid')
    const useCache = request === fetch && !(api && token)
    const entry = useCache && cache.get(input)
    if (entry && !fresh && entry.expires > Date.now()) return entry.bytes
    const resource = u.pathname === '/search/issues' ? 'search' : 'core'
    const resume = Math.max(budget[resource] ?? 0, budget.secondary ?? 0)
    if (api && resume > Date.now()) throw new DataError('rate-limit', new Date(resume).toISOString())
    const headers: Record<string, string> = browser ? {} : { 'User-Agent': 'PR-Passport/1.0' }
    if (api) {
      headers.Accept = /^\/repos\/[^/]+\/[^/]+\/contents\//.test(u.pathname)
        ? 'application/vnd.github.raw+json'
        : 'application/vnd.github+json'
      // The 2026 API omits merge_commit_sha on public PRs. Never substitute the branch head.
      headers['X-GitHub-Api-Version'] = /\/pulls\/\d+$/.test(u.pathname) ? '2022-11-28' : '2026-03-10'
      if (token) headers.Authorization = `Bearer ${token}`
    }
    const deadline = AbortSignal.timeout(12000)
    const transfer = AbortSignal.any([signal, deadline])
    try {
      const res = await request(u, {
        signal: transfer,
        headers,
        redirect: 'manual',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      })
      const remaining = res.headers.get('x-ratelimit-remaining')
      const exhausted = remaining === '0'
      const resetAt = Number(res.headers.get('x-ratelimit-reset')) * 1000
      const validReset = resetAt > Date.now() && resetAt < Date.now() + 86_400_000
      if (api && resource === 'core' && browser && remaining && /^\d{1,9}$/.test(remaining)) {
        client.report(Number(remaining), validReset ? new Date(resetAt).toISOString() : undefined)
      }
      if (api && exhausted && validReset) {
        budget[resource] = resetAt
      }
      if (!res.ok) {
        let secondary = false
        if (api && res.status === 403 && res.body) {
          const message = await readBytes(res.body, 8192, transfer)
          secondary = /secondary rate limit/i.test(utf8.decode(message))
        } else await res.body?.cancel()
        const location = res.headers.get('location')
        if (res.status >= 300 && res.status < 400 && location) {
          const next = new URL(location, u)
          if (next.origin !== u.origin) throw new DataError('invalid')
          return bytes(next.href, redirects + 1, attempt)
        }
        if (res.status === 404 || res.status === 410) {
          if (useCache) forget(input)
          throw new DataError('not-found')
        }
        if (
          secondary ||
          res.status === 429 ||
          (res.status === 403 && (res.headers.has('retry-after') || exhausted))
        ) {
          const time = Number(res.headers.get('retry-after')) * 1000
          const now = Date.now()
          const until = time > 0 ? now + time : secondary ? 0 : resetAt
          const reset = until > now && until < now + 86_400_000 ? until : now + 60_000
          if (api) {
            const key = secondary || !exhausted ? 'secondary' : resource
            budget[key] = Math.max(reset, budget[key] ?? 0)
          }
          throw new DataError('rate-limit', new Date(reset).toISOString())
        }
        throw new DataError(res.status >= 500 ? 'network' : 'unavailable')
      }
      const data = await readBytes(res.body, u.host === 'registry.npmjs.org' ? 20 * mib : 6 * mib, transfer)
      if (useCache) save(input, data)
      return data
    } catch (cause) {
      if (signal.aborted) throw signal.reason
      const error =
        cause instanceof DataError ? cause : new DataError(deadline.aborted ? 'timeout' : 'network')
      if (error.code === 'network' && !attempt) return bytes(input, redirects, 1)
      throw error
    }
  }
  return {
    signal,
    versions,
    bytes,
    async json<T>(url: string) {
      const data = await bytes(url)
      try {
        return JSON.parse(utf8.decode(data)) as T
      } catch {
        throw new DataError('invalid')
      }
    },
  }
}
