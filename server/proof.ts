import type { Lock, Snapshot } from './locks.ts'
import { type Focus, type Passport, routeDetails } from './passport.ts'

/** One reproducible witness, including immutable Git links even for a branch snapshot. */
export function proof(report: Passport, focus: Focus) {
  const { pull, pkg, release, locks } = routeDetails(report, report.routes[focus.routeIndex])
  const lock = locks[focus.lockIndex]
  const repository = `https://github.com/${pull.repo}`
  const request = `${repository}/pull/${pull.number}`
  const merged = `${repository}/blob/${pull.mergeSha}/`
  const published = `${repository}/blob/${release.gitHead}/`
  const manifest = `${pkg.directory ? `${pkg.directory}/` : ''}package.json`
  const registry = `https://registry.npmjs.org/${pkg.name}`
  return {
    checkedAt: report.checkedAt,
    index: report.coverage,
    author: pull.author,
    request: {
      title: pull.title,
      url: request,
      metadata: `https://api.github.com/repos/${pull.repo}/pulls/${pull.number}`,
      files: `${request}/files`,
      mergedAt: pull.mergedAt,
      mergeSha: pull.mergeSha,
      commit: `${repository}/commit/${pull.mergeSha}`,
      file: merged + pkg.file,
      blob: pkg.mergeBlob,
      manifest: merged + manifest,
    },
    release: {
      ...release,
      name: pkg.name,
      metadata: `${registry}/${release.version}`,
      history: registry,
      compare: `${repository}/compare/${pull.mergeSha}...${release.gitHead}`,
      manifest: published + manifest,
      file: published + pkg.file + (release.line ? `#L${release.line}` : ''),
      archiveMember: `package/${pkg.file.slice(pkg.directory ? pkg.directory.length + 1 : 0)}`,
    },
    lock: lock
      ? {
          ...lock,
          commit: `https://github.com/${lock.repo}/commit/${lock.sha}`,
          raw: `https://raw.githubusercontent.com/${lock.repo}/${lock.sha}/${lock.path}`,
        }
      : null,
    scope:
      'One retained file and, when present, an exact lockfile match. This does not establish installation, execution or first adoption.',
  }
}

export function lockAt(
  { repo, ref, sha, path, committedAt, url, sha256 }: Snapshot,
  { integrity, line, endLine }: Pick<Lock, 'integrity' | 'line' | 'endLine'>,
): Lock {
  return {
    repo,
    ref,
    sha,
    path,
    line,
    endLine,
    committedAt,
    sourceSha256: sha256,
    integrity,
    url: `${url}#L${line}${endLine ? `-L${endLine}` : ''}`,
  }
}
