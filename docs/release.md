# PR Passport 1.0.0

**You wrote 3 lines of code. Find out how far they traveled.**

[Watch the real tour](media/demo.webm) · [Inspect a proof](media/pr-passport-87-evidence.json) · [Get started](../README.md#quick-start) · [简体中文](../README.zh-CN.md)

Follow a public GitHub pull request through the changes that survived in an npm archive and into projects that locked those exact bytes. Try [picocolors #87](https://github.com/alexeyraspopov/picocolors/pull/87) and follow it to [Vite 6.0.0](https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L5768-L5769). Open the timeline, select a different destination and export the evidence for that specific snapshot.

## Highlights

- A static browser client for [GitHub Pages](deployment.md). No sign-in, database, application server or key required. It accepts a GitHub handle, profile URL or public PR link.
- A route explorer with source links, branch and file evidence, digest comparison, replay and a searchable timeline. English and Simplified Chinese, light and dark themes, keyboard navigation and reduced motion.
- Local PNG, standalone SVG, README Markdown and JSON exports. [Profile repositories](profile-card.md) can opt into weekly updates. A copied route reopens the requested version and destination when they can still be verified.
- A dated index with 112 repositories, 174 snapshots and 231,490 exact lockfile entries as of 12 December 2026. Each query loads the directory and only the required index partitions. The four featured passports work without upstream API requests.
- The Node service remains available for operators who need shared caching or dynamically rendered image endpoints.

## Read the numbers

Profile scans check up to five of the 30 most recently updated public merges. Only verified matches count. Lockfile entries can include development or transitive dependencies. They cannot establish installation, execution or the first time a project adopted a change. Bundled or transformed sources can hide genuine matches. See [coverage](index.md), [evidence rules](evidence.md) and [checks performed](verification.md).

A new scan needs public access to GitHub and npm. Anonymous requests share a network quota. The app reports interruptions and keeps evidence it has already confirmed. A generic cover is used for social crawlers on Pages. Download the PNG to share a personal result.

## For maintainers

Use [the release inventory](licenses.md) and [launch kit](launch.md) before redistribution. The source release includes MIT-licensed project code and separately licensed resources. Only `dist-pages/` is needed at a static host. Use a fresh build for a different repository path. No automatic migration or storage service is required.
