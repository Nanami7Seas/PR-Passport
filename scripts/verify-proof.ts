import { readFile, stat } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { materialize } from '../server/analyze.ts'
import { DataError, type Source } from '../server/model.ts'
import { parseTarget } from '../server/passport.ts'
import { lockAt, proof } from '../server/proof.ts'
import { exactVersion, isPackageName } from '../server/registry.ts'
import { loadSettings } from '../server/settings.ts'
import { publicSource } from '../server/source.ts'
import { inspect } from '../server/upstream.ts'
import { fetchSnapshot, validateSource } from './index.ts'

type Evidence = ReturnType<typeof proof>

// Treat the export as an untrusted claim. No URL, command or response body in
// it is used directly for network access. The index and samples are never read.
export async function verifyProof(
  input: unknown,
  source: Source,
  signal: AbortSignal,
  fetchLock = fetchSnapshot,
) {
  const claim = input as Evidence
  const target = typeof claim?.request?.url === 'string' ? parseTarget(claim.request.url) : undefined
  const selection = claim?.release
  if (
    target?.kind !== 'pr' ||
    !isPackageName(selection?.name) ||
    typeof selection.version !== 'string' ||
    !exactVersion(selection.version) ||
    typeof selection.archiveMember !== 'string' ||
    !selection.archiveMember.startsWith('package/')
  )
    throw new DataError('invalid')
  const lock = claim.lock
  if (lock !== null) {
    if (!lock || typeof lock.sha !== 'string' || !/^[a-f0-9]{40}$/.test(lock.sha))
      throw new DataError('invalid')
    validateSource(lock)
  }
  const pull = await inspect(source, target.repo, target.number, () => {}, selection)
  if (pull.author !== claim.author || !pull.packages.some((p) => p.releases.length))
    throw new DataError(pull.issues.find((i) => i !== 'limited') ?? 'mismatch')
  const scan = lock && (await fetchLock(lock, signal, true))
  const report = materialize(
    target,
    { author: pull.author, checkedAt: claim.checkedAt, pulls: [pull], issues: [] },
    claim.index,
    (name, version) =>
      scan
        ? scan.pins
            .filter((pin) => pin.name === name && pin.version === version)
            .map((pin) => lockAt(scan.snapshot, pin))
        : [],
  )
  const routeIndex = report.routes.findIndex((r) => r.locks.length || !lock)
  if (routeIndex < 0) throw new DataError('mismatch')
  const actual = proof(report, { routeIndex, lockIndex: 0 })
  // Compare the fields serialized by the browser. The user's local scan time
  // and the historical coverage totals are context, outside this proof.
  for (const field of ['request', 'release', 'lock', 'scope'] as const) {
    if (!isDeepStrictEqual(JSON.parse(JSON.stringify(actual[field])), claim[field]))
      throw new DataError('mismatch')
  }
  return actual
}

if (import.meta.main) {
  const path = process.argv[2]
  if (!path || process.argv.length !== 3) {
    console.error('Usage: pnpm verify:proof <evidence.json>')
    process.exitCode = 1
  } else {
    try {
      loadSettings()
      const info = await stat(path)
      if (!info.isFile() || info.size > 256 * 1024) throw new DataError('invalid')
      const data: unknown = JSON.parse(await readFile(path, 'utf8'))
      const signal = AbortSignal.timeout(180000)
      const source = publicSource(signal, () => [], process.env.GITHUB_TOKEN)
      const evidence = await verifyProof(data, source, signal)
      console.log(
        'Verified',
        evidence.request.url,
        '→',
        `${evidence.release.name}@${evidence.release.version}`,
      )
      console.log(
        evidence.lock ? evidence.lock.url : 'Release evidence only. No downstream lock was supplied.',
      )
    } catch (error) {
      // Git and filesystem errors may include local paths, proxy details or credentials.
      console.error(
        'Could not reproduce the proof.',
        error instanceof DataError ? error.code : 'Check the file, Git 2.49+ and network connectivity.',
      )
      process.exitCode = 1
    }
  }
}
