<p align="center">
  <img src="public/passport.svg" width="60" height="66" alt="">
</p>
<h1 align="center">PR Passport</h1>
<p align="center">
  <strong>You wrote 3 lines of code.<br>Find out how far they traveled.</strong>
</p>

[**Try PR Passport**](https://nanami7seas.github.io/PR-Passport/) · [Watch the tour](docs/media/demo.webm) · [Audit a route](docs/evidence.md) · [简体中文](README.zh-CN.md)

Trace a public GitHub pull request through the **actual npm package** to exact versions in other projects’ lockfiles. Enter a username, profile URL or PR link. No sign-in required.

On October 16, 2024, [a change to color detection](https://github.com/alexeyraspopov/picocolors/pull/87) landed in picocolors. Less than 19 minutes later, [npm published 1.1.1](https://registry.npmjs.org/picocolors/1.1.1). You can still find that exact archive in [two lines of Vite’s lockfile](https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L5768-L5769). The same version and SHA-512 digest appear in **107 distinct downstream repositories** in the bundled index.

[![A real route from picocolors through npm to Vite, the matching hashes, a Vue snapshot and a share card](docs/media/demo.gif)](docs/media/demo.webm)

## Quick start

The GitHub Pages edition runs in your browser. Use **Try a real example** to open a saved passport without spending GitHub API requests. For a local copy, install a patched Node.js 24 release (24.12 or newer) and pnpm 11.25.0, then run from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build:pages
pnpm preview:pages
```

Open [PR Passport locally](http://127.0.0.1:4318/PR-Passport/). If you need pnpm, run `npm install --global --ignore-scripts pnpm@11.25.0`.

- **Inspect the evidence.** Open [picocolors #87](http://127.0.0.1:4318/PR-Passport/#/pr/alexeyraspopov/picocolors/87), select Vite, then **Compare digests**. Explore **Timeline** to filter 143 matching snapshots by year or project.
- **Try your account.** Enter a GitHub username or a profile URL like `https://github.com/calvintwr`. The scanner checks up to five of the 30 most recently updated merged PRs. It favors different repositories, indexed names and likely source changes. You can pick another recent PR to check separately.
- **Trace a specific change.** Paste `https://github.com/debug-js/debug/pull/876` or another public PR URL. This bypasses sampling and works beyond the four featured reports.

For fresh scans, your browser contacts GitHub and npm directly and loads relevant slices of the lockfile index. Keep credentials out of the search field. [GitHub’s anonymous REST quota](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) is generally 60 requests an hour per IP, with a separate search limit. A scan can use several requests. If a scan stops, check the retry time or open a saved example.

## Put a route on your profile

Select a release and destination. Open **Share passport → GitHub README**, download `pr-passport.svg` next to your README and paste the generated Markdown. The 800 × 270 SVG preserves the index date. Click it to revisit the selected release and lockfile revision. [Optional weekly updates](docs/profile-card.md) run in your own public repository with its built-in GitHub token.

[![PR Passport SVG for alexeyraspopov, linked to the full social image](docs/media/card.svg)](docs/media/image.png)

**Social image** saves a personalized 1200 × 630 PNG in your browser. Use a public deployment to copy a shareable link. The link identifies the account or PR and reopens the route with available data, so results may change. Social preview crawlers see the site's common cover. Attach your PNG to show your own route.

## Four routes you can check

Each row shows **one** matching release and an immutable link to Vite v6.0.0. The last column counts distinct repositories across **all** releases verified for that PR in the bundled index.

| Contributor    | Merged PR                                                              | Published package                                               | Lockfile lines          | Projects |
| -------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------- | ----------------------- | -------: |
| alexeyraspopov | [picocolors #87](https://github.com/alexeyraspopov/picocolors/pull/87) | [picocolors@1.1.1](https://registry.npmjs.org/picocolors/1.1.1) | [5768–5769][vite-pico]  |      107 |
| gtm-nayan      | [strip-ansi #49](https://github.com/chalk/strip-ansi/pull/49)          | [strip-ansi@7.1.0](https://registry.npmjs.org/strip-ansi/7.1.0) | [6691–6692][vite-strip] |       47 |
| llimllib       | [ansi-regex #58](https://github.com/chalk/ansi-regex/pull/58)          | [ansi-regex@6.1.0](https://registry.npmjs.org/ansi-regex/6.1.0) | [3714–3715][vite-ansi]  |       22 |
| calvintwr      | [debug #926](https://github.com/debug-js/debug/pull/926)               | [debug@4.3.7](https://registry.npmjs.org/debug/4.3.7)           | [4242–4243][vite-debug] |      105 |

[vite-pico]: https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L5768-L5769
[vite-strip]: https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L6691-L6692
[vite-ansi]: https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L3714-L3715
[vite-debug]: https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L4242-L4243

[![A contributor passport and interactive route from picocolors to Vite](docs/media/passport.png)](docs/evidence.md)

### What a stamp proves

1. **GitHub.** A public PR identifies the contributor and merge. A source patch and blob must agree with the resulting commit, including for squash merges.
2. **npm.** The scanner checks package boundaries, repository identity, publication time and Git ancestry. At least one changed file must survive in the release source. The corresponding file in the SHA-512-checked archive must match that source byte for byte.
3. **A downstream snapshot.** A reachable record in another repository’s lockfile must match the package name, exact version and archive integrity. Choose **Evidence JSON** to download the selected proof with hashes, paths and upstream links.

To replay the [browser export](docs/media/pr-passport-87-evidence.json) without trusting the saved reports or index, use Git 2.49+ and a network connection. This downloads the exact upstream records and pinned lockfile again.

```sh
pnpm verify:proof docs/media/pr-passport-87-evidence.json
```

A **possible** release lacks a piece of evidence and contributes zero to the totals. Missing or contradictory records, transformed source, reverts and sampling limits can all stop a route. A verified release may still have no matching lock. [See the worked example and negative cases](docs/evidence.md).

**Scope on December 12, 2026** · 112 curated repositories · 174 pinned lockfiles · 14,353 npm package names · 231,490 exact records. The index covers npm lockfile v2/v3 and pnpm v9, including development, optional and transitive dependencies. Open **Coverage** to browse the inputs. [Rebuild or extend the index](docs/index.md).

A lockfile records a resolution. It cannot prove installation, execution, first adoption or the full reach of a contribution. The globe is illustrative. Project locations carry no geographic meaning.

## Host it for free

The static build outputs `dist-pages/`. A public repository on GitHub Free can serve it with [Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) and [standard Actions runners](https://docs.github.com/en/billing/concepts/product-billing/github-actions). No application server, database or personal token is required. See the [deployment guide](docs/deployment.md) for publishing, weekly index updates and hosting limits.

For local development, run `pnpm dev` and open [localhost:4173](http://localhost:4173). The optional Node.js server supports a server-side read-only GitHub token, shared caching and live image URLs. Run `pnpm build` followed by `pnpm start` for production or follow the [Docker instructions](docs/deployment.md).

## Explore the project

- [Release notes](docs/release.md) · [Desktop](docs/media/home.png) · [Mobile](docs/media/mobile.png) · [Light theme](docs/media/passport-zh.png)
- [Development and contributions](CONTRIBUTING.md) · [Architecture and HTTP API](docs/architecture.md) · [Verification](docs/verification.md)
- [Research and trade-offs](docs/research.md) · [Brand and launch assets](docs/launch.md) · [Security](SECURITY.md)
- [MIT license](LICENSE) · [Third-party assets and notices](THIRD_PARTY_NOTICES.md)
