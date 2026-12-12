# The downstream lockfile index

When a PR reaches a published npm version, PR Passport looks for the **same tarball** in public Git history. The static site downloads just the relevant slices of the [compressed index](../data/locks.json.gz). The optional Node server loads that file at startup. Looking up a locked version requires no GitHub request. Analyzing a new contribution still needs the upstream evidence described in [How to audit a route](evidence.md).

## From Git history to GitHub Pages

The v1 checkout covers **112 projects, 174 snapshots, 14,353 npm package names and 231,490 records** as of 12 December 2026. The sample includes 18 additional repositories and 17 additional historical releases compared with the previous 139-snapshot build. Every original record was retained, including its file digest and source lines.

1. `pnpm build:pages` runs the [data packer](../scripts/pages-data.ts). It materializes the four featured reports from the same upstream records and lockfile checks as the Node server. The home page loads small previews from `data/explore.json`. Opening a featured report needs only that report's JSON.
2. A new scan loads the manifest and a compressed directory containing package names and snapshot metadata. The [browser reader](../web/shards.ts) uses the first six bits of the package name's SHA-256 to choose one of 64 buckets. A package absent from the directory requires no bucket download. The v1 directory was 95,450 bytes, with a median bucket size of about 86 kB and a maximum of 116,727 bytes.
3. The catalog pins the manifest and featured JSON by SHA-256. Each compressed file is named after its own digest and checked before decompression. A stale deployment, missing file or mismatched digest interrupts that lookup. Reload the page to read the latest catalog. The hashes detect mixed or damaged files. The source lockfile and its immutable commit remain the independent evidence for every route.

The [weekly job](../.github/workflows/refresh-index.yml) requests a fresh build of the public Pages site at 04:37 UTC on Mondays. GitHub can delay scheduled runs. It resolves the configured refs and deploys only after a successful build and checks. On failure, the previous Pages deployment remains available. The job does not commit changes to the repository or refresh the upstream PR examples. A regular code deployment uses the snapshot checked into Git, which may be older than a weekly deployment. See the coverage panel for the actual date served.

## Check a destination yourself

Open [Vite v6.0.0, lines 5768–5769](https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L5768-L5769). Compare the name, version and integrity string with [npm's picocolors 1.1.1 metadata](https://registry.npmjs.org/picocolors/1.1.1). The Vite commit pins those bytes. Its [workspace entry](https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L99-L101) also illustrates why a semver range alone would be insufficient.

For an npm example, [VS Code 1.96.0](https://github.com/microsoft/vscode/blob/138f619c86f1199955d53b4166bef66ef252935c/package-lock.json#L6218-L6221) locked [`ms@2.1.3`](https://registry.npmjs.org/ms/2.1.3). The [same file contains a second version](https://github.com/microsoft/vscode/blob/138f619c86f1199955d53b4166bef66ef252935c/package-lock.json#L12139-L12142) with a different digest. Each can only support a route for its own archive.

Run this from the checkout to inspect the stored record, including the SHA-256 of the original lockfile.

```sh
node --input-type=module -e "import { lookup } from './server/locks.ts'; console.log(lookup('picocolors','1.1.1').find(s => s.repo === 'vitejs/vite' && s.ref === 'v6.0.0'))"
```

For a large file that GitHub cannot preview, substitute its repository, commit SHA and path into `https://raw.githubusercontent.com/{owner}/{repo}/{sha}/{path}`. Use the original bytes for digest checks. A local checkout may have converted line endings.

## Read coverage

The [source list](../data/locks.sources.json) is a curated sample of public GitHub projects, including frameworks, tools, libraries and apps. Some have several historical release tags. A `HEAD` entry follows the default branch **when a new index is built**. Stored links always use [the resolved commit ID](https://docs.github.com/en/repositories/working-with-files/using-files/getting-permanent-links-to-files). A project may later change dependencies, move, disappear or rewrite history.

Open **Index coverage** in the app, inspect `data/coverage.json` under the static site root, or request `GET /api/coverage` on the optional server to see the exact revisions, paths, file digests and entry counts. You can also read the summary offline.

```sh
node --input-type=module -e "import { coverage } from './server/locks.ts'; console.log(coverage)"
```

| Field                     | What is counted                                                                                                                          |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `projects`                | Distinct owner/repository names, compared case-insensitively.                                                                            |
| `snapshots`               | Unique repository, commit SHA and lockfile path combinations.                                                                            |
| `packages`                | Distinct npm package names across eligible records.                                                                                      |
| `records`                 | One row per exact name, version and SHA-512 digest in each snapshot. Repeated install locations and peer contexts collapse into one row. |
| `updatedAt`               | UTC completion time of the last successful index build.                                                                                  |
| `snapshots[].committedAt` | Git committer timestamp for the observed revision. It can differ from the time the lockfile changed or a release was published.          |

The sample favors JavaScript tooling. It cannot tell us what fraction of all consumers it covers. Missing destinations may simply fall outside these repositories, lockfile paths, revisions or formats. Dates describe observations. Establishing first adoption would require a separate history search.

## When a record qualifies

The [builder](../scripts/index.ts) follows recorded resolutions from workspace roots. It rejects malformed documents and duplicate keys. Syntax-tree offsets preserve the original evidence line numbers, even in a multi-document file.

| Format                                                                                          | Selection rule                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [npm package-lock v2 and v3](https://docs.npmjs.com/cli/v11/configuring-npm/package-lock-json/) | Start at the root and linked workspaces. Follow each dependency to its nearest nested or hoisted `node_modules` location. Require the canonical npm tarball URL. Exclude extraneous nodes, link records themselves, bundled entries and contradictory names.                                                                                                                                    |
| [pnpm lockfile v9](https://pnpm.io/lockfile-format)                                             | Start at each importer in the [final project document](https://pnpm.io/lockfile). Follow resolved references, including aliases and peer contexts, into `snapshots`. Join reachable entries to exact `packages` records. Skip patch hashes and all versions of names listed under `patchedDependencies`. Exclude custom resolutions, registry revisions and uncompressed-tar integrity targets. |

For npm, a workspace root needs both a [workspace declaration](https://docs.npmjs.com/cli/v11/using-npm/workspaces/) and a top-level link to the directory. The parser supports simple paths, star globs and exclusions. Advanced patterns outside this subset disable workspace discovery. An active dependency can also lead to an in-tree local link. Only roots contribute development dependencies. Entries explicitly marked [extraneous](https://github.com/npm/cli/blob/latest/workspaces/arborist/README.md) cannot introduce dependencies. A directory retained in the file without a qualifying link is insufficient.

Both formats reject explicit package names that contradict the lockfile key. Both require exact version labels and a canonical SHA-512 digest. A range, download count, lockfile comment or unreachable package entry cannot create a destination. A repeated version with a different digest has a separate identity. The [report builder](../server/analyze.ts) requires an exact match to the [verified release](evidence.md), excludes the source repository, and discards downstream commits dated before publication. Multiple locks in one repository count as one destination.

Development, optional, peer and transitive records can qualify. A lockfile describes a resolved dependency tree. It cannot show whether someone installed the package, executed a line of code, built a particular binary or deployed a service. Build scripts and local patches outside the lockfile are also invisible. Other lock formats and unsupported variants are outside the sample.

## Evaluate profile selection

The [diagnostic cohort](../scripts/study.ts) includes 20 hand-picked public contributors, including all four featured authors. On 12 December 2026, 600 search items yielded 599 eligible PRs after the normal input checks. The two strategies each selected 100 PRs, up to five per profile from the 30 most recently updated merged PRs.

| Check                                                                              | Repository diversity and indexed names | Current selection, also considering titles and repeated projects |
| ---------------------------------------------------------------------------------- | -------------------------------------: | ---------------------------------------------------------------: |
| Previously verified featured PRs selected out of two present in the search window  |                                      1 |                                                                2 |
| PRs passing the npm metadata screen                                                |                                     14 |                                                               16 |
| PRs with at least one matching release that also declares a Git commit (`gitHead`) |                                      7 |                                                               11 |
| Profiles with any metadata candidate, with or without a Git commit                 |                                      7 |                                                                7 |
| Selected PRs with unavailable package metadata                                     |                                      3 |                                                                3 |

The current selection recovered both [picocolors #87](https://github.com/alexeyraspopov/picocolors/pull/87) and [debug #926](https://github.com/debug-js/debug/pull/926). The other two featured PRs fell outside these recent search results. The metadata screen tries an npm name matching the repository name. A positive requires matching repository metadata, a release after the PR merge, the canonical tarball URL and a subsequent lock in another project with the same exact version and digest. A different package name or monorepo structure can hide a candidate.

**The screen cannot establish that a change shipped.** We checked the 16 current candidates against the evidence rules and found matches on six PRs from three profiles. The observed floor is **3 of 20 profiles** in this deliberately selected cohort. This is not a population estimate. Another 81 selected PRs fell outside the name, time and lock screen, and three lacked usable metadata. We did not run all 100 PRs through the entire verifier.

- The three matching picocolors PRs were [#86](https://github.com/alexeyraspopov/picocolors/pull/86), [#88](https://github.com/alexeyraspopov/picocolors/pull/88) and [#87](https://github.com/alexeyraspopov/picocolors/pull/87). The first two mention benchmarks but also changed files that shipped. The evidence for #86 was a TypeScript declaration file. This illustrates why the report describes file inclusion and makes no claim about execution.
- [debug #926](https://github.com/debug-js/debug/pull/926) matched 105 projects. [type-is #50](https://github.com/jshttp/type-is/pull/50) matched 44, including [Angular](https://github.com/angular/angular/blob/5dd2c450a1caaaadb11ccdb9b323b3f152883375/pnpm-lock.yaml#L10887-L10888). [negotiator #63](https://github.com/jshttp/negotiator/pull/63) matched 47, including [Vite](https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L5549-L5550). Those last two PRs belong to the same contributor and reached 59 distinct repositories together.
- Ten candidates yielded no verified locks. One [TypeScript PR](https://github.com/microsoft/TypeScript/pull/58640) encountered a size limit. Other checks encountered missing commit metadata, unsupported sources or files absent from the published archive. These observations do not disprove downstream use.

For a lower-cost check, `--probe` counts a previously verified example only if that exact PR and contributor are among the current five selections. For every other metadata candidate, it attempts a full source, archive and lockfile check. A profile without a candidate is left unverified. This can establish a lower bound for the sample but will miss matches on other PRs.

Run the optional study separately from CI. A full scan can take several minutes and hundreds of GitHub REST requests. Set `GITHUB_TOKEN` in the process environment for public read-only access if needed. Only successful public responses are cached. Offline replay may lack responses such as a 404 for a nested package manifest. Cached responses and local reports stay in the ignored `.work/study/` directory. Keep these files local. The reports separate confirmed projects, candidate counts and interruptions. An interrupted scan with no verified result records `null`.

```sh
node scripts/study.ts             # Collect fresh search and evidence data
node scripts/study.ts --resume    # Reuse responses from the last 24 hours
node scripts/study.ts --probe --resume # Inspect selected metadata candidates
node scripts/study.ts --candidates # Cached GitHub data, allow missing npm metadata
node scripts/study.ts --offline   # Read only cached public responses, regardless of age
```

The offline and candidate-only modes depend on a previous local collection. Fresh searches can return different PRs and counts.

## Refresh or verify the data

The bundled index is sufficient for normal use. Maintainers rebuilding it need a development install, public HTTPS access to GitHub and a recent Git. Use Git 2.49 or newer for [verification by exact revision](https://git-scm.com/docs/git-clone/2.49.0). Neither command needs a GitHub token.

```sh
# Audit every pinned commit and lockfile without moving the sample.
node scripts/index.ts --verify

# Continue an interrupted audit. Recheck local bytes before fetching any missing commits.
node scripts/index.ts --verify --resume

# Read remaining pins through GitHub REST if Git transport is unavailable.
node scripts/index.ts --verify --resume --api

# Refresh all configured refs, including default branches.
pnpm run index

# Add new entries appended at the end of the source list, preserving all existing pins.
node scripts/index.ts --extend

# If a refresh was interrupted, reuse successful downloads from the last 24 hours.
node scripts/index.ts --resume

# Run deterministic checks after a refresh.
node --test tests/locks.test.ts tests/shards.test.ts
```

The CLI uses two workers and shallow, blobless, bare Git clones. It reads only the requested lockfile blob from each commit. No project is checked out and no package scripts run. Each Git command has a 90-second deadline and an 8 MiB output limit. [Git's low-speed guard](https://git-scm.com/docs/git-config#Documentation/git-config.txt-httplowSpeedLimit) also stops an HTTP transfer below one byte per second for 30 seconds. A transport failure can trigger one fresh clone after 1.5 seconds. An explicit HTTP 4xx response or rate limit stops that fetch. Allow several minutes for a full run.

A failed source blocks replacement of the previous index. Successful downloads are staged in the ignored `.work/index/cache/` directory. Refresh and verification use separate checkpoints. Only `--resume` reads them. It rechecks the digest and re-parses the bytes of each checkpoint less than 24 hours old. For pinned audits, the recorded commit, Git timestamp and file digest must also match the index.

A successful refresh atomically replaces the gzip file. Rebuild the static site or restart the server to load it. Verification reads the exact recorded commits and compares the reconstructed index, including file hashes, Git timestamps and line ranges. It retains the original build timestamp. Each successful run clears its own checkpoints.

Use `--extend` only when appending sources to a trusted, audited index. It requires the previous manifest entries in their original order, reuses every prior commit unchanged and fetches just the new sources. Use `--extend --resume` to retry an interrupted addition. A full refresh is required when changing or removing existing entries.

The optional `--api` flag is available only with `--verify`. For each missing pin it requests [Git commit metadata](https://docs.github.com/en/rest/git/commits#get-a-commit) and [raw repository content](https://docs.github.com/en/rest/repos/contents#get-repository-content) at that SHA. The same digest and parsing rules apply. REST checks run serially, use the [server's optional read-only credential](deployment.md#configuration) and accept response bodies up to 6 MiB. Budget two GitHub core requests per missing snapshot. A full anonymous audit will usually exhaust the hourly allowance. Respect the reset time before resuming.

To add a project, add one object to [locks.sources.json](../data/locks.sources.json). Provide a public `owner/repo`, a branch or tag under `ref` (or `HEAD`), and the repository-relative lockfile path. Pick an actual project file, avoiding test fixtures and vendored copies. Review the refreshed coverage and check sample evidence links before committing both files. Follow the [deployment guide](deployment.md) when refreshing the bundled examples.
