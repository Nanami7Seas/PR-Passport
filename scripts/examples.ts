import { readFile, rename, writeFile } from 'node:fs/promises'
import { analyze, interrupted, materialize } from '../server/analyze.ts'
import { coverage, lookup, versions } from '../server/locks.ts'
import { fromPath, type RecordSet } from '../server/passport.ts'
import { loadSettings } from '../server/settings.ts'
import { publicSource } from '../server/source.ts'
import { inspect } from '../server/upstream.ts'

loadSettings()
const keys = [
  '/pr/alexeyraspopov/picocolors/87',
  '/pr/chalk/strip-ansi/49',
  '/pr/chalk/ansi-regex/58',
  '/pr/debug-js/debug/926',
]
const destination = 'data/examples.json'
let samples: Record<string, RecordSet> = {}
try {
  samples = JSON.parse(await readFile(destination, 'utf8'))
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
}
const filter = process.argv[2]
const selected = filter ? keys.filter((key) => key.includes(filter)) : keys
if (!selected.length) throw new Error('No matching example. Choose a PR number or a repository name.')
for (const key of selected) {
  const target = fromPath(key)
  if (!target) throw new Error('Invalid example')
  try {
    const source = publicSource(AbortSignal.timeout(120000), versions, process.env.GITHUB_TOKEN)
    const result = await analyze(target, source, inspect, (p) => console.log(p.stage, p.detail))
    const report = materialize(target, result, coverage, lookup)
    console.log(
      key,
      result.author,
      report.routes.map((r) => r.locks.length),
      result.pulls[0]?.issues,
    )
    if (interrupted(result)) throw new Error('Incomplete analysis. Retaining the existing example.')
    if (!report.routes.some((r) => r.locks.length)) throw new Error('No verified locks')
    samples[key] = result
    await writeFile(`${destination}.tmp`, `${JSON.stringify(samples, null, 2)}\n`)
    await rename(`${destination}.tmp`, destination)
  } catch (error) {
    console.error(key, error instanceof Error ? error.message : 'analysis failed')
    process.exitCode = 1
  }
}
