import { randomUUID } from 'node:crypto'
import { readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { analyze, interrupted, materialize } from '../server/analyze.ts'
import { DataError } from '../server/model.ts'
import { fromPath, issueOf, type Passport, readFocus } from '../server/passport.ts'
import { card } from '../server/share.ts'
import { publicSource } from '../server/source.ts'
import { inspect } from '../server/upstream.ts'
import { openIndex } from '../web/shards.ts'

// A copied Pages link follows weekly data updates without executing any code
// from the live site. A plain route uses the generator's pinned local index.
export function profileRoute(input: string) {
  let route = input
  let base: string | undefined
  if (input.startsWith('https://')) {
    const url = new URL(input)
    if (
      !/^[a-z\d-]+\.github\.io$/i.test(url.host) ||
      url.username ||
      url.password ||
      url.search ||
      !/^\/(?:[\w.-]+\/)*$/.test(url.pathname)
    )
      throw new DataError('invalid')
    base = new URL('data/', url).href
    route = url.hash.slice(1)
  }
  const pos = route.indexOf('?')
  const target = fromPath(pos < 0 ? route : route.slice(0, pos))
  if (!target) throw new DataError('invalid')
  const query = new URLSearchParams(pos < 0 ? '' : route.slice(pos + 1))
  if ([...query.keys()].some((k) => !['via', 'to', 'step'].includes(k) || query.getAll(k).length !== 1))
    throw new DataError('invalid')
  return { target, query, base }
}

export async function updateCard(file: string, report: Passport, query: URLSearchParams) {
  const focus = readFocus(report, query)
  if (
    report.previous ||
    interrupted(report) ||
    focus.missing ||
    !report.routes[focus.routeIndex]?.locks[focus.lockIndex]
  )
    throw new DataError('unavailable')
  const svg = card(report, query)
  const previous = await readFile(file, 'utf8').catch((e: NodeJS.ErrnoException) => {
    if (e.code !== 'ENOENT') throw e
  })
  if (previous === svg) return false
  const temp = `${file}.${randomUUID()}`
  try {
    await writeFile(temp, svg, { flag: 'wx' })
    await rename(temp, file)
  } catch (error) {
    await unlink(temp).catch(() => {})
    throw error
  }
  return true
}

if (import.meta.main) {
  try {
    if (process.argv.length !== 4 || !process.argv[3].endsWith('.svg')) throw new DataError('invalid')
    const { target, query, base } = profileRoute(process.argv[2])
    const signal = AbortSignal.timeout(120_000)
    const index = base ? await openIndex(signal, undefined, base) : await import('../server/locks.ts')
    const source = publicSource(signal, index.versions, process.env.GITHUB_TOKEN)
    if ('prepare' in index) {
      source.prepare = index.prepare
      source.has = index.has
    }
    const records = await analyze(target, source, inspect, () => {})
    const report = materialize(target, records, index.coverage, index.lookup)
    const written = await updateCard(process.argv[3], report, query)
    console.log(written ? 'Wrote verified card.' : 'Verified card unchanged.')
  } catch (error) {
    console.error(`Could not verify the selected route (${issueOf(error)}). No card was replaced.`)
    process.exitCode = 1
  }
}
