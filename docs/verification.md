# Release verification

Checked on 12 December 2026, on Windows with Node.js 24.22.3, pnpm 11.25.0 and Git 2.54.0. These results describe the included index and reports. Public profiles, GitHub search, API availability and lockfiles can change.

## Reproduce the local checks

Start from a clean directory. The deterministic suite uses the shipped evidence, small positive and negative inputs and controlled failures. It does not need a GitHub credential. The browser suites serve the Pages build on loopback port 4318 and the Node build on 4317. Each stops its test server on exit.

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm build:pages
pnpm exec playwright install chromium webkit
pnpm test:pages
pnpm test:e2e
pnpm audit
```

| Check                                                           | Observed result                                                                                                                                                                          |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript, Biome and production build                          | All exited successfully.                                                                                                                                                                 |
| [Node tests](../tests/)                                         | 91 passed. Covered merge identity, package boundaries, archive and source checks, lock reachability, replay, interrupted scans and cache recovery.                                       |
| [Static site](../tests/pages/)                                  | 30 passed. Covered both browsers, including a project subdirectory, cancellation, failed refreshes, a deleted user, stale catalogs, damaged data and independent share sessions.         |
| [Node site](../tests/browser/)                                  | 30 passed, split equally between desktop Chromium and mobile WebKit with an iPhone 13 device profile.                                                                                    |
| [Automated accessibility checks](../tests/browser/a11y.spec.ts) | No violations reported by the selected WCAG 2.0 and 2.1 A/AA axe rules on the audited states. Keyboard navigation and modal focus return also passed. This is a limited automated check. |
| Dependency audit                                                | pnpm reported no known vulnerabilities for this lockfile on the check date.                                                                                                              |
| Rendering                                                       | The PNG decoded at 1200 × 630 and the standalone SVG at 800 × 270. The generated Markdown reopened the selected downstream revision in a new browser context.                            |

Desktop and mobile checks covered the homepage, preferences, coverage, evidence nodes, replay, year and project filters, the share dialog and retry. Controlled responses exercised missing users, empty contributions, a failed catalog, cancellation, a stalled proxy, partial results and an outdated shared selection. The server tests separately simulate GitHub primary and secondary limits and verify that one disconnected tab cannot cancel another tab’s scan.

Visual review included both languages and themes, with widths from 320 to 1440 CSS pixels. The [gallery](launch.md) comes from the production app. The [capture script](../scripts/capture.ts) records a real browser tour and exports the displayed evidence. The [GIF](media/demo.gif) has 12 frames. The [WebM](media/demo.webm) played for 20 seconds at 1440 × 920 in Chromium.

## Public data checks

The four [saved reports](../data/examples.json) came from the same upstream analyzer as live scans. To reproduce the upstream refresh, run `pnpm examples` with network access. This **writes** the example file on success. Review any differences before updating the examples or media.

| PR                                                                     | Verified release versions  | Repositories across those versions |
| ---------------------------------------------------------------------- | -------------------------- | ---------------------------------: |
| [picocolors #87](https://github.com/alexeyraspopov/picocolors/pull/87) | 1.1.1                      |                                107 |
| [strip-ansi #49](https://github.com/chalk/strip-ansi/pull/49)          | 7.1.0, 7.1.2               |                                 47 |
| [ansi-regex #58](https://github.com/chalk/ansi-regex/pull/58)          | 6.1.0                      |                                 22 |
| [debug #926](https://github.com/debug-js/debug/pull/926)               | 4.4.3, 4.4.0, 4.3.7, 4.3.5 |                                105 |

The picocolors route has 143 matching snapshots, including [these lines in Vite v6.0.0](https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L5768-L5769). The two strip-ansi versions have 38 and 14 distinct repositories. Five overlap, yielding 47 total. The [index guide](index.md) explains how records are selected. A snapshot cannot establish execution, installation or first adoption.

### Rebuild the index at its recorded commits

```sh
node scripts/index.ts --verify
```

The 12 December 2026 build at 07:53 UTC contains 174 snapshots, with 119 pnpm files and 55 npm files. It covers 231,490 exact records for 14,353 npm package names in 112 distinct repositories.

The initial pinned audit rechecked 138 files using Git and one [VS Code lockfile](https://github.com/microsoft/vscode/blob/138f619c86f1199955d53b4166bef66ef252935c/package-lock.json) via GitHub REST after a transport timeout. We compared every one of those 139 snapshots and 190,874 records to confirm the extension retained them. We separately retrieved the 35 new files at their recorded commit IDs and checked the 40,616 additional records. [Shard tests](../tests/shards.test.ts) compare the static lookup against the Node index, including ordering and integrity values.

### Check one route independently

```sh
pnpm verify:proof docs/media/pr-passport-87-evidence.json
```

The [replay command](../scripts/verify-proof.ts) retrieves the original PR, source, publication, archive and downstream Git evidence without reading the bundled reports or lock index. It verifies the selected file and release against the [browser export](media/pr-passport-87-evidence.json). The replay reproduced picocolors 1.1.1 and the Vite v6.0.0 match at lines 5768–5769. The [evidence policy](evidence.md) describes what it can prove.

### Check live discovery

```sh
pnpm build:pages
pnpm test:pages:live
```

The [live Pages test](../tests/pages-live.ts) opens a temporary static preview on port 4320. Chromium looks up [debug #876](https://github.com/debug-js/debug/pull/876), which is outside the four saved reports. WebKit looks up [calvintwr](https://github.com/calvintwr). Each browser contacts GitHub and npm. Node replays the same public responses in memory and compares the complete reports. No token is supplied to the browser. The test requires available anonymous quota and network access. The [twenty-profile study](index.md#evaluate-profile-selection) separately checks how well the sampler selects promising PRs.

On 12 December 2026, both comparisons passed. Chromium recorded 26 public URLs for @CommanderRoot's PR and verified debug 4.3.4 and 4.3.7 in 34 distinct downstream repositories. WebKit recorded 45 public URLs for @calvintwr and checked five merged PRs in five repositories. It verified four debug releases with 105 distinct downstream repositories. These URL counts include public sources outside GitHub REST. They cannot predict the quota cost for another visitor.

We also ran `node scripts/study.ts --probe --resume` after the API reset. For 20 public profiles, the sampler selected 100 PRs from 599 eligible items. We checked all 16 metadata candidates, including two existing verified reports. Six PRs across three contributors produced matches. Read the [cohort and limitations](index.md#evaluate-profile-selection) before interpreting these counts.

The [optional Node live test](../tests/live.ts) uses Chromium on port 4316. Run `pnpm build` then `pnpm test:live` with public network access. In the baseline run with 139 snapshots it resolved debug #876, queried calvintwr, reused the same profile via URL, checked both image formats and followed the selected link in a fresh browser context. The live checks are separate from deterministic CI.

## Boundary of this run

- A fresh source extraction and frozen install downloaded 55 packages with no reuse. Both production builds and the browser suites passed. The two builds of the static site were identical across all 93 files. We also served a separate ZIP extraction with a file-only HTTP server. From each of the four examples, we selected Vite v6.0.0, compared both digests, downloaded JSON, PNG and SVG, and opened the Markdown link in a fresh WebKit session in Chinese with the light theme.
- Desktop Chromium and a mobile WebKit profile ran locally. Physical phones, screen readers and third-party social crawlers were outside this run.
- Both engines used local responses at a simulated GitHub Pages HTTPS origin to check the repository subpath, cover URL, SVG, Markdown and copied and downloaded workflows pinned to the build commit. Remote GitHub rendering, live HTTPS deployment and link previews on external networks require a public host.
- No container runtime was available on the test machine. The [CI workflow](../.github/workflows/ci.yml) includes a Linux build and container smoke test. That workflow and the Docker image have not been run on hosted infrastructure.
