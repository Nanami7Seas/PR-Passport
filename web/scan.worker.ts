import { analyze, fallback, interrupted, lostEvidence, materialize } from '../server/analyze.ts'
import { readBytes, sha256 } from '../server/bytes.ts'
import { DataError } from '../server/model.ts'
import { fromPath, issueOf, type Passport, pathFor } from '../server/passport.ts'
import { browserSource } from '../server/source.ts'
import { inspect } from '../server/upstream.ts'
import { asset } from './paths.ts'
import type { ScanEvent, ScanRequest } from './scan.ts'
import { openIndex } from './shards.ts'

const reports = new Map<string, Passport>()
const send = (event: ScanEvent) => postMessage(event)
async function readExample(path: string, digest: string) {
  const response = await fetch(asset(`data/examples${path}.json`), {
    signal: AbortSignal.timeout(10000),
    credentials: 'omit',
    cache: 'no-cache',
  })
  if (!response.ok) throw new DataError('unavailable')
  const bytes = await readBytes(response.body, 4 * 1024 * 1024)
  if ((await sha256(bytes)) !== digest) throw new DataError('invalid')
  const report: Passport = JSON.parse(new TextDecoder().decode(bytes))
  if (report.path !== path) throw new DataError('invalid')
  return report
}

async function run({ path, fresh, version, exampleHash }: ScanRequest): Promise<Passport> {
  const target = fromPath(path)
  if (!target || path !== pathFor(target) || !version) throw new DataError('invalid')
  if (!globalThis.crypto?.subtle) throw new DataError('unavailable')
  const key = version + path
  let saved = reports.get(key)
  if (saved && !fresh && Date.parse(saved.checkedAt) + (interrupted(saved) ? 60000 : 3600000) > Date.now())
    return { ...saved, cached: true }
  if (!saved && exampleHash) {
    try {
      saved = await readExample(path, exampleHash)
      if (!fresh) return { ...saved, cached: true }
    } catch (error) {
      if (!fresh) throw error
    }
  }
  const deadline = new AbortController()
  const timer = setTimeout(() => deadline.abort(new DataError('timeout')), 75000)
  try {
    const index = await openIndex(deadline.signal, version)
    const source = browserSource(
      deadline.signal,
      index.versions,
      (remaining, resetAt) => send({ type: 'budget', remaining, resetAt }),
      fresh,
    )
    source.prepare = index.prepare
    source.has = index.has
    const records = await analyze(target, source, inspect, (progress) => send({ type: 'progress', progress }))
    if (saved && interrupted(records) && lostEvidence(saved, records)) {
      return {
        ...saved,
        previous: true,
        cached: true,
        retryAt: records.retryAt,
        issues: [...new Set([...saved.issues, ...records.issues, ...records.pulls.flatMap((p) => p.issues)])],
      }
    }
    const report = materialize(target, records, index.coverage, index.lookup)
    reports.set(key, report)
    if (reports.size > 20) reports.delete(reports.keys().next().value as string)
    return report
  } catch (error) {
    if (issueOf(error) === 'not-found') {
      // A removed target invalidates the live scan. Only an independently
      // checksummed, dated example may still be shown as a historical record.
      const hadLiveScan = reports.delete(key)
      if (!exampleHash) throw error
      if (hadLiveScan) saved = await readExample(path, exampleHash).catch(() => undefined)
    }
    if (saved) return { ...saved, ...fallback(saved, error), previous: true, cached: true }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

self.onmessage = async ({ data }: MessageEvent<ScanRequest>) => {
  try {
    send({ type: 'result', report: await run(data) })
  } catch (error) {
    send({
      type: 'error',
      issue: issueOf(error),
      retryAt: error instanceof DataError ? error.retryAt : undefined,
    })
  }
}
