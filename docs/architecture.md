# How PR Passport works

The unit of evidence is a specific changed source file in a specific published archive. The unit of reach is a distinct downstream GitHub repository with at least one qualifying lockfile snapshot. A verified release can have zero observed downstream projects.

```mermaid
flowchart LR
  Input[Profile or PR] --> Scan[Shared analyzer in a web worker or Node]
  Scan --> GH[GitHub PR and commit]
  GH --> Package[Nearest package manifest]
  Package --> NPM[npm publication and archive]
  NPM --> Check[Source retention check]
  Check --> Saved[(Upstream reports)]
  Git[Public Git snapshots] --> Build[Offline lockfile parser]
  Build --> Index[(Pinned index)]
  Saved --> Join[Package + version + SHA-512]
  Index --> Join
  Join --> Result[Passport and route evidence]
  Result --> UI[React explorer]
  Result --> Images[SVG and PNG]
```

## Static runtime

[Vite](../vite.config.ts) writes a project-relative build into `dist-pages/`. The browser loads `data/explore.json` for the gallery. Opening a featured passport checks its SHA-256 and reads its materialized evidence. The coverage panel loads another small JSON file with the same index version. The gallery never needs to fetch the full lockfile database.

[Links](../web/paths.ts) keep the target after the hash, for example `#/u/calvintwr` or `#/pr/alexeyraspopov/picocolors/87?step=commit`. The optional `via` and `to` values identify the release and lockfile revision rather than their array offsets. A new tab verifies live targets again. No report store or redirect page is required at the host.

1. [The client](../web/scan.ts) passes a canonical target, catalog version, optional saved-example digest and refresh flag to a dedicated [worker](../web/scan.worker.ts). It accepts progress, quota, result and error events. Canceling a pending scan terminates that worker. Closing the page discards its in-memory response and report caches.
2. [The transport](../server/source.ts) omits credentials in browsers. Public requests are limited to GitHub REST, GitHub Raw and the npm registry, with deadlines, status handling and size limits. The same [inspector](../server/upstream.ts) checks file and Git ancestry evidence on both platforms. [Web Crypto and bounded gzip streams](../server/bytes.ts) support digest and archive checks without executing source code.
3. [The reader](../web/shards.ts) verifies the expected manifest, downloads its compressed package directory for sampling, then retrieves the relevant hash buckets for release selection. The [index guide](index.md) explains versioning and partial failure. The worker caches at most 20 passports keyed by target and index version for an hour, or one minute for interrupted reports. It keeps a saved scan when a refresh loses evidence under interruption.
4. The [share sheet](../web/Share.tsx) renders a standalone SVG and uses local fonts and globe artwork to generate a PNG in the browser. The [profile workflow](profile-card.md) verifies evidence again before updating a committed file. All route counts and proof exports use the shared data types.

## Optional Node runtime

One Node.js 24 process handles HTTP, streams progress, serves static assets and renders images. The server runs erasable TypeScript directly. Vite builds the React client and provides middleware for development. The deployment has no database or background worker. It loads the gzip index and four upstream examples once at startup. Each process has its own limits and memory caches.

1. [Input handling](../server/passport.ts) parses a login, GitHub profile or pull request URL and produces a canonical path. The path is the report key. The server validates it independently. The browser sends a relative API request and never receives registry or GitHub credentials.
2. [The analysis service](../server/service.ts) checks the disk cache and bundled reports. Multiple visitors waiting for the same target share one in-flight job. Disconnecting a tab removes its observer. The last disconnect aborts the request tree. An explicit refresh reuses a scan already in progress for that key.
3. [Discovery](../server/analyze.ts) resolves a public GitHub identity and searches public merged PRs. Profile sampling uses repository diversity, indexed names and title hints. GitHub's total, recent candidates and the smaller set actually checked have separate fields. A direct PR bypasses search.
4. [The inspector](../server/upstream.ts) obtains merge evidence, locates packages, chooses bounded release candidates, checks Git ancestry and verifies changed files against the npm archive. [The evidence policy](evidence.md) documents rejection rules, source limits and the REST version exception.
5. The server persists a **RecordSet** containing upstream observations. It materializes a **Passport** by joining them to [the current index](../server/locks.ts) on package, version and canonical SHA-512. It rejects self-matches and commits dated before publication. Replacing the index and restarting immediately changes the downstream join even for a cached report. Rechecking upstream candidates separately may find additional versions.
6. The [route explorer](../web/Journey.tsx), [JSON export](../server/proof.ts) and [image renderer](../server/share.ts) read the same selected release and snapshot. The default route has the most distinct matched repositories for one release. Passport totals deduplicate across all routes. Projects with several snapshots and packages present in several checked PRs count once in their respective totals.

## Node HTTP interface

All routes use GET. HEAD is accepted for probes. Replace `{target}` with `u/<login>` or `pr/<owner>/<repo>/<number>`. Use the domain root as the external origin. [Deployment settings](deployment.md) control canonical URLs and caching.

| Path                  | Response                                                                     |
| --------------------- | ---------------------------------------------------------------------------- |
| `/`                   | Discovery page                                                               |
| `/{target}`           | Public result page, including Open Graph metadata                            |
| `/api/explore`        | Featured route summaries, index totals and optional source URL               |
| `/api/coverage`       | Coverage and the pinned snapshot inventory with paths and digests            |
| `/api/scan/{target}`  | Newline-delimited JSON stream of observations, then a result or error        |
| `/card/{target}.svg`  | Self-contained 800 × 270 README card                                         |
| `/image/{target}.png` | Server-rendered 1200 × 630 image. Add `?download` for an attachment          |
| `/healthz`            | Local readiness and the number of indexed projects, with no upstream request |
| `/notices.txt`        | Asset credits and bundled license texts in production                        |

A scan request can succeed at the HTTP layer and end in an error. Read each complete line as a single [Event](../server/passport.ts), keeping partial lines across chunks. A cache hit may only produce the final event. Try the interface without a frontend.

```sh
curl -fsSN http://127.0.0.1:4173/api/scan/pr/alexeyraspopov/picocolors/87
```

- `progress` carries a stage, current operation detail and the PR position. Profile discovery starts with total zero because the selection is unknown. Stages can repeat for different files or releases.
- `result` contains `report`. Its `pulls` contain packages and releases. Each route points to zero-based `pull`, `pkg` and `release` positions within that report. Its `locks` array can be empty. Inspect issues on the report and individual PRs, including when there are verified routes.
- `error` contains `issue` and an optional ISO `retryAt`. Invalid target paths receive HTTP 400 before the stream starts. Image requests that cannot complete an initial scan may return 503.

`?refresh=1` on the scan bypasses result freshness and the response cache. It respects quotas. Page, card and image URLs can specify `via` for the PR, package and version plus `to` for the destination repository, immutable SHA and path. [The same helper](../server/passport.ts) serializes and resolves these values on the server and client. A shared selection lost to a newer scan is identified explicitly. The current route is then shown. A public URL resolves the latest available report. Archive a downloaded image and evidence JSON to retain a historical result.

## Failure and storage policy

| Boundary              | Behavior                                                                                                                                                                                                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Remote transport      | HTTPS on the three allowlisted origins. Same-origin redirects only, at most three. GitHub authorization is restricted to its REST origin. A request has 12 seconds. One transient network failure can retry once.                                     |
| Public response bytes | 6 MiB per GitHub response and 20 MiB per registry response. An in-memory FIFO caches up to 48 MiB or 500 public responses for ten minutes. Individual entries above 6 MiB and authenticated API responses are excluded.                               |
| Concurrent work       | Six distinct jobs and at most 20 starts per rolling minute, per process. GitHub reset times pause requests for the exhausted resource. Secondary limits cover both core and search.                                                                   |
| Timeouts              | The server aborts after 75 seconds and retains completed checks where possible. The client stops waiting after 95 seconds if a proxy never finishes the stream.                                                                                       |
| Results               | Atomic replacement of hashed filenames under `CACHE_DIR`. Normal freshness is six hours, temporary failures one minute. The cache refuses entries older than 30 days and prunes toward 450 entries at 500. Bundled observations are dated separately. |
| Partial updates       | An interrupted scan that loses previously checked PRs or releases can return the prior report with `previous` and issue details. A complete new analysis can supersede stale claims. A missing public target returns an error on refresh.             |
| Images                | Up to 32 rendered PNGs in memory. Cacheable image responses allow one hour of freshness and a day of stale-while-revalidate. Incomplete reports use no-store. External Markdown image proxies can cache separately.                                   |

No GitHub call is needed for a downstream lookup. The [index builder](../scripts/index.ts) is a maintainer tool outside the request path. It uses two workers, temporary bare Git repositories and atomic output. [The index guide](index.md) explains its inputs, checkpoint format and verification command. The [proof verifier](../scripts/verify-proof.ts) re-fetches a single pinned snapshot and the claimed release without using the current index.

## Extending the system

- A new lockfile reader should return only reachable, exact archive records, with source positions for humans. Add fixtures for stale records, range-only input and a conflicting digest before changing the manifest.
- For another registry, model package coordinates, archive checks, source ownership and version rules explicitly. Make the ecosystem part of persistent keys and the route join before introducing names that could collide with npm. Version or invalidate affected caches.
- For another visualization, consume the materialized routes. Reuse `stats` and `proof`. Keep rejected candidates and verified evidence separate in the graph, card and accessible text.
- For a busier deployment, measure request rate and cache reuse first. Rate-limit at the proxy. Additional processes duplicate the index and do not coordinate upstream quotas, so account for this before scaling out.
