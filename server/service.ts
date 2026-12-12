import { readFileSync } from 'node:fs'
import { analyze, fallback, type Inspector, interrupted, lostEvidence, materialize } from './analyze.ts'
import { coverage, lookup, versions } from './locks.ts'
import { DataError, type Source } from './model.ts'
import { fromPath, type Passport, type Progress, pathFor, type RecordSet, type Target } from './passport.ts'
import { publicSource } from './source.ts'
import { store } from './store.ts'
import { inspect } from './upstream.ts'

const hour = 3600000
type Observer = (progress: Progress) => void
interface Job {
  cancel: AbortController
  listeners: Set<Observer>
  result: Promise<Passport>
}
interface Options {
  dir: string
  source?: (signal: AbortSignal, fresh: boolean) => Source
  inspector?: Inspector
  deadlineMs?: number
}
function bind(target: Target, records: RecordSet) {
  return materialize(target, records, coverage, lookup)
}
const samples: Record<string, RecordSet> = JSON.parse(
  readFileSync(new URL('../data/examples.json', import.meta.url), 'utf8'),
)
export const examples = Object.entries(samples)
  .map(([key, set]) => {
    const target = fromPath(key)
    if (!target) throw new Error('Invalid sample path')
    return bind(target, set)
  })
  .filter((r) => r.routes.some((route) => route.locks.length))

export function service(options: Options) {
  const jobs = new Map<string, Job>()
  const reports = store(options.dir)
  const source =
    options.source ??
    ((signal: AbortSignal, fresh: boolean) =>
      publicSource(signal, versions, process.env.GITHUB_TOKEN, fetch, fresh))
  // A shared budget limits uncached upstream work, including requests from social crawlers.
  const starts: number[] = []
  function allow() {
    const now = Date.now()
    while (starts.length && starts[0] + 60000 <= now) starts.shift()
    if (jobs.size >= 6 || starts.length >= 20)
      throw new DataError('rate-limit', new Date(now + 60000).toISOString())
    starts.push(now)
  }
  async function cached(target: Target) {
    const key = pathFor(target)
    return (await reports.get(key)) ?? samples[key]
  }
  async function run(target: Target, saved: RecordSet | undefined, fresh: boolean, job: Job) {
    const deadline = new AbortController()
    const timer = setTimeout(() => deadline.abort(new DataError('timeout')), options.deadlineMs ?? 75000)
    const signal = AbortSignal.any([job.cancel.signal, deadline.signal])
    try {
      const records = await analyze(target, source(signal, fresh), options.inspector ?? inspect, (p) => {
        for (const notify of job.listeners) notify(p)
      })
      job.cancel.signal.throwIfAborted()
      const passport = bind(target, records)
      if (saved && interrupted(records) && lostEvidence(saved, records)) {
        const previous = bind(target, saved)
        return {
          ...previous,
          previous: true,
          cached: true,
          retryAt: records.retryAt,
          issues: [
            ...new Set([...previous.issues, ...records.issues, ...records.pulls.flatMap((p) => p.issues)]),
          ],
        }
      }
      await reports.put(pathFor(target), records)
      return passport
    } catch (error) {
      if (!saved || !(error instanceof DataError) || error.code === 'not-found') throw error
      return { ...bind(target, fallback(saved, error)), previous: true, cached: true }
    } finally {
      clearTimeout(timer)
    }
  }
  return {
    cached,
    async scan(target: Target, signal: AbortSignal, notify: Observer, fresh = false): Promise<Passport> {
      const key = pathFor(target)
      const saved = await cached(target)
      signal.throwIfAborted()
      const ttl = saved && interrupted(saved) ? 60000 : 6 * hour
      if (!fresh && saved && (saved === samples[key] || Date.parse(saved.checkedAt) + ttl > Date.now()))
        return { ...bind(target, saved), cached: true }
      let job = jobs.get(key)
      if (!job) {
        try {
          allow()
        } catch (error) {
          if (!saved) throw error
          return { ...bind(target, fallback(saved, error)), previous: true, cached: true }
        }
        const created: Job = {
          cancel: new AbortController(),
          listeners: new Set(),
          result: Promise.resolve()
            .then(() => run(target, saved, fresh, created))
            .finally(() => {
              if (jobs.get(key) === created) jobs.delete(key)
            }),
        }
        job = created
        jobs.set(key, created)
      }
      // Canceling one tab must not kill another tab's scan.
      const listener = (p: Progress) => notify(p)
      job.listeners.add(listener)
      let stop: () => void = () => {}
      const aborted = new Promise<never>((_, reject) => {
        stop = () => reject(signal.reason)
        signal.addEventListener('abort', stop, { once: true })
      })
      try {
        return await Promise.race([job.result, aborted])
      } finally {
        signal.removeEventListener('abort', stop)
        job.listeners.delete(listener)
        if (!job.listeners.size && jobs.get(key) === job) {
          jobs.delete(key)
          job.cancel.abort()
        }
      }
    },
  }
}
