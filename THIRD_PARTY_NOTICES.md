# Third-party notices

The [project MIT license](LICENSE) covers the original PR Passport code and passport artwork. Dependencies, fonts, third-party marks and public data retain their respective terms. PR Passport is independent of the projects it describes. Their inclusion does not imply sponsorship or endorsement.

The [release inventory](docs/licenses.md) distinguishes the files published to GitHub Pages from the packages used to develop and self-host the project.

## Software and fonts

Keep `notices.txt` and `licenses.txt` alongside the published site. The production browser bundle includes React, React DOM and Scheduler (MIT), Lucide React (ISC, with additional MIT notices for Feather icons) and the Fontsource packages below. The Pages build also includes the project license and the Acorn license for the analysis worker. The optional Node.js server serves credits at `/notices.txt` and the browser bundle licenses at `/licenses.txt`. See [package.json](package.json) and the [lockfile](pnpm-lock.yaml) for exact versions.

- Space Grotesk by [Florian Karsten and contributors](https://github.com/floriankarsten/space-grotesk), including the [static Bold font](https://github.com/floriankarsten/space-grotesk/blob/master/fonts/ttf/static/SpaceGrotesk-Bold.ttf) used by the image renderer. [OFL 1.1](assets/fonts/SpaceGrotesk-OFL.txt).
- [IBM Plex Mono](https://github.com/IBM/plex) by IBM, including the [static Medium face](https://github.com/google/fonts/tree/main/ofl/ibmplexmono). [OFL 1.1](assets/fonts/IBMPlexMono-OFL.txt).
- [DM Sans](https://github.com/googlefonts/dm-fonts) by the DM Sans Project Authors. [OFL 1.1](assets/fonts/DMSans-OFL.txt).
- [Acorn](https://github.com/acornjs/acorn) parses JavaScript for retention checks. [MIT license](https://github.com/acornjs/acorn/blob/8.19.2/acorn/LICENSE).
- The optional Node.js renderer and asset generators use the unmodified native resvg-js v2.6.2. Its [source code](https://github.com/thx/resvg-js/tree/v2.6.2) and [MPL 2.0 license](https://github.com/thx/resvg-js/blob/v2.6.2/LICENSE) are available from that project.

## Project names and marks

The site refers to [GitHub](https://brand.github.com/foundations/logo) and the [npm registry](https://docs.npmjs.com/policies/logos-and-usage/) as the sources of public records. GitHub is a registered trademark of GitHub, Inc. npm is a registered trademark of npm, Inc.

Three small icons identify downstream repositories in the explorer and appear in screenshots and recordings. The project license grants no rights to the owners' trademarks.

- The [Next.js symbol](https://github.com/simple-icons/simple-icons/blob/15.0.0/icons/nextdotjs.svg) comes from Simple Icons. Its [CC0 dedication](https://github.com/simple-icons/simple-icons/blob/15.0.0/LICENSE.md) applies to the collection. Individual marks remain subject to their respective policies. See the [Simple Icons disclaimer](https://github.com/simple-icons/simple-icons/blob/develop/DISCLAIMER.md) and [Vercel brand guidelines](https://vercel.com/geist/brands).
- The Vue logo was designed by [Evan You](https://github.com/yyx990803). This free explorer displays the [unmodified artwork](https://github.com/vuejs/art/blob/master/logo.svg) to illustrate Vue's dependency records. The logo is licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) with [additional permissions and restrictions](https://github.com/vuejs/art). Review these terms before reusing the artwork, particularly for commercial products or merchandise.
- The unmodified Vite icon comes from [Vite v6.0.0](https://github.com/vitejs/vite/blob/v6.0.0/docs/public/logo.svg). The [project license](https://github.com/vitejs/vite/blob/v6.0.0/LICENSE) below also covers Vite's client runtime.

```text
MIT License

Copyright (c) 2019-present, VoidZero Inc. and Vite contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Geography

The [globe generator](scripts/globe.ts) draws [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) land polygons from [world-atlas](https://github.com/topojson/world-atlas). The resulting image is decorative. The following ISC notice accompanies world-atlas.

```text
Copyright 2013-2019 Michael Bostock

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
```

## Public observations

The repository includes a [manifest of public lockfiles](data/locks.sources.json), a derived index of facts about specific snapshots, and [limited records of public pull requests and npm versions](data/examples.json). Each route links to the source project, the registry and the original evidence. The project does not redistribute analyzed tarballs in this repository. Original software, contributor identities and titles remain associated with their respective upstream projects. See [data coverage](docs/index.md) and [the evidence policy](docs/evidence.md).
