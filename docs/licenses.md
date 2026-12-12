# Release inventory

The [MIT license](../LICENSE) covers PR Passport's original code and artwork. The [third-party notices](../THIRD_PARTY_NOTICES.md) include the source links, trademark notices and separate terms for bundled assets. Keep these files with a source release.

## What goes online

The Pages job publishes `dist-pages/`. The browser downloads static assets, including the following dependencies.

| Component                                          | Reviewed version       | Terms                           |
| -------------------------------------------------- | ---------------------- | ------------------------------- |
| React, React DOM, Scheduler                        | 19.3.1, 19.3.1, 0.28.0 | MIT                             |
| Lucide React, including icons derived from Feather | 1.90.0                 | ISC and the bundled MIT notices |
| Acorn in the analysis worker                       | 8.19.2                 | MIT                             |
| DM Sans and Space Grotesk from Fontsource Variable | 5.3.1                  | SIL OFL 1.1                     |
| IBM Plex Mono from Fontsource                      | 5.3.2                  | SIL OFL 1.1                     |
| Vite client preload code                           | 8.4.2                  | MIT                             |

Vite generates the browser license list. [The Pages build](../scripts/pages-notices.ts) adds the project and worker licenses to `licenses.txt` and combines them with the credits in `notices.txt`. Check both files after changing dependencies, especially worker imports. A build tool can miss dependencies in a separate worker bundle.

The public index stores package and version observations, integrity hashes, file locations and commit references. The four featured scans contain limited public PR and release metadata. The [evidence guide](evidence.md) describes verification. Upstream package archives and source files used for those checks are excluded from the site.

## Artwork and fonts

- The [brand generator](../scripts/brand.ts) draws the avatar and outlined wordmarks from the project's passport symbol. [The globe](../scripts/globe.ts) uses [public-domain Natural Earth land data](https://www.naturalearthdata.com/about/terms-of-use/) through world-atlas 2.0.2. Its ISC notice is included in the credits.
- The site ships unmodified WOFF and WOFF2 files from the three Fontsource packages. The Node renderer uses the [Space Grotesk Bold](https://github.com/floriankarsten/space-grotesk/blob/master/fonts/ttf/static/SpaceGrotesk-Bold.ttf) and [IBM Plex Mono Medium](https://github.com/google/fonts/blob/main/ofl/ibmplexmono/IBMPlexMono-Medium.ttf) TTF files in [assets/fonts](../assets/fonts/). Preserve the OFL texts when redistributing the fonts. The [OFL FAQ](https://openfontlicense.org/ofl-faq/) explains the separate treatment of rendered graphics.
- [Next.js](https://vercel.com/geist/brands), [Vue](https://github.com/vuejs/art) and [Vite](https://github.com/vitejs/vite/tree/v6.0.0) appear as examples of projects with public dependency records. Their symbols also appear in the product walkthrough. Use the original PR Passport symbol to identify this project. A commercial fork should review these assets and its screenshots, especially the Vue logo's noncommercial and share-alike terms.

## What stays off Pages

The optional Node server and brand generator use resvg-js 2.6.2. When distributing a native binary, retain its [MPL 2.0 notice](https://github.com/thx/resvg-js/blob/v2.6.2/LICENSE) and tell recipients where to obtain the [corresponding source](https://github.com/thx/resvg-js/tree/v2.6.2). Changes to covered files carry additional [MPL source obligations](https://www.mozilla.org/en-US/MPL/2.0/FAQ/).

Build and test tools include Sharp 0.35.6 with platform-specific libvips packages, Playwright 1.66.0, axe-core 4.14.1, TypeScript 7.0.2, Biome 2.6.10 and Lightning CSS 1.33.0. These tools and their native libraries remain in the build environment. Redistributing a development environment or a container requires a separate review of its actual contents, including the base image and native binaries.

## Dependency check on 12 December 2026

For each of the 147 package entries in [pnpm-lock.yaml](../pnpm-lock.yaml), the exact name, version and integrity value matched the [public npm registry](https://registry.npmjs.org/) version metadata. The counts below include transitive dependencies and platform alternatives. The review also checked 55 locally installed package manifests on Windows x64. This is a record of declared package licenses. It does not audit every file inside every native binary.

| Declared license expression              | Entries |
| ---------------------------------------- | ------: |
| MIT                                      |      43 |
| Apache-2.0                               |      38 |
| MPL-2.0                                  |      27 |
| MIT OR Apache-2.0                        |      11 |
| LGPL-3.0-or-later                        |      10 |
| ISC                                      |       9 |
| OFL-1.1                                  |       3 |
| Apache-2.0 AND LGPL-3.0-or-later         |       3 |
| Apache-2.0 AND LGPL-3.0-or-later AND MIT |       1 |
| BSD-3-Clause                             |       1 |
| 0BSD                                     |       1 |

The LGPL entries belong to the Sharp image tooling and its platform packages. No Sharp or libvips executable is copied to Pages. Recheck registry metadata and generated notices when changing the [dependency manifest](../package.json) or lockfile.
