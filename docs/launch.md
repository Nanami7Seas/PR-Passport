# PR Passport launch kit

Use the route and footage below to introduce the project. Copy public links from your own deployment after configuring its domain. The repository contains no assumed production host.

[![PR Passport discovery screen](../public/cover.png)](media/demo.webm)

## Repository details

**Short description**

Trace a merged GitHub pull request into an npm release and the projects that locked that exact archive. Explore the evidence and share a personal contribution passport.

**Suggested topics**

`open-source` · `github-profile` · `pull-requests` · `npm` · `lockfile` · `dependency-graph` · `data-visualization` · `typescript` · `github-pages` · `self-hosted`

## Short posts

> You wrote 3 lines of code. Find out how far they traveled.
>
> PR Passport follows a GitHub PR into an npm tarball and a downstream lockfile. Pick a project, check the exact lines and share your route. Start with picocolors #87 and Vite v6.0.0.

> 你写下了 3 行代码。看看它们走了多远。
>
> 从一个合并的 PR 出发，PR Passport 带你查到 npm 发布包里的文件，再走到下游项目的锁文件。可以先看看 picocolors #87 和 Vite v6.0.0 之间的联系，再给自己的贡献做一张护照。

Pair either post with the [demo](media/demo.webm) or [project cover](../public/cover.png). Include your actual repository or public instance URL. A [specific Vite snapshot](https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L5768-L5769) is a useful source link.

## A 30-second walkthrough

1. Open the featured picocolors route and click **Merge commit**. Point to the changed file.
2. Select **npm release**. The file was reformatted between merge and publication. The changed statements survived and the archive contains the exact publication file.
3. Select Vite. Open **Compare digests**, then click the lockfile line link. Open **Timeline**, search for `vuejs/core` and select `v3.5.13`.
4. Open **Share passport**. Switch between the PNG and README card. Point out that the share link opens the chosen evidence.

**Suggested alt text** · A GitHub pull request leads through its merge commit to picocolors 1.1.1. A branching diagram displays Vite, Next.js and Vue lockfile snapshots. An orange passport stamp marks the verified match.

## Asset inventory

| Asset                                                                                               | Use                                                           |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| [SVG icon](../public/passport.svg) · [512 px avatar](../assets/brand/avatar.png)                    | Favicon, repository avatar or small project mark              |
| [On dark](../assets/brand/wordmark-on-dark.svg) · [On light](../assets/brand/wordmark-on-light.svg) | Outlined wordmarks with transparent backgrounds               |
| [1280 × 640 cover](../public/cover.png)                                                             | Repository social preview and homepage metadata               |
| [Walkthrough video](media/demo.webm) · [GIF](media/demo.gif)                                        | Browser recording and a smaller set of frames for Markdown    |
| [Homepage](media/home.png) · [中文首页](media/home-zh.png)                                          | Discovery in dark and light themes                            |
| [Passport](media/passport.png) · [中文护照](media/passport-zh.png) · [Mobile](media/mobile.png)     | Graph and evidence panels                                     |
| [Timeline](media/timeline.png)                                                                      | Chronological snapshot explorer with year and project filters |
| [PNG](media/image.png) · [SVG](media/card.svg) · [JSON](media/pr-passport-87-evidence.json)         | Actual exports for picocolors #87 and Vite v6.0.0             |

Use midnight `#080F1E`, orange `#FF9454` and near-white `#F4F8FF`. The main typefaces are Space Grotesk, DM Sans and IBM Plex Mono. Use the [third-party notices](../THIRD_PARTY_NOTICES.md) when reusing project marks. Refer to contributors by their public handle without suggesting endorsement.

## Regenerate and review

Run `pnpm brand` for the icon derivatives. Run `pnpm build:pages` and `pnpm capture` after installing Chromium and WebKit as described in [Contributing](../CONTRIBUTING.md). The capture script visits a temporary static preview, records a real route, downloads its graphics and evidence, and captures the cover directly from the homepage. Build again to copy the new cover into `dist-pages/`.

Review the [current index](index.md) before quoting counts. Say which projects locked a specific version at a known commit. Leave runtime usage, installation counts, geographic travel, first adoption and sponsorship claims out of the announcement. No post, upload or remote action runs during capture.
