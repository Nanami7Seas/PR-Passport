# Contributing to PR Passport

You can help by tracing one public route, reporting a missing match, improving a translation or adding a lockfile source. A useful first contribution is to follow [the worked example](docs/evidence.md) and flag the first step someone else could not reproduce. Issues and pull requests in English or 简体中文 are welcome.

## Choose a runtime

For changes to the browser scanner, project paths or static exports, build and serve the exact Pages files. Run `pnpm install --frozen-lockfile`, `pnpm build:pages` and `pnpm preview:pages`. Visit [the static site](http://127.0.0.1:4318/PR-Passport/) and stop the preview before running the browser suite. A static build has no `/api` requests. Test the optional server separately when touching shared code.

## Start a development server

Use Node.js 24.12 or later on the 24.x line and pnpm 11.25.0. The [CI workflow](.github/workflows/ci.yml) records the exact baseline. Run these commands from the root of your checkout.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:4173](http://localhost:4173) and try a featured journey. Node runs the TypeScript server directly and watches its imports. Vite serves the client through the same port. Run `pnpm typecheck` separately because both development paths erase types. Restart the process after updating JSON, the lock index or environment variables.

The sample routes and ordinary test suite need no GitHub credential. [Server settings](.env.example) are optional. Use the [deployment guide](docs/deployment.md) when a proxy or higher GitHub quota is necessary. Never use a private repository or secret in a fixture, browser trace or screenshot.

## Where a change belongs

| Goal                                       | Start here                                                                                                     | Smallest useful check                                           |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Fix a false attribution                    | [Upstream checks](server/upstream.ts), [source retention](server/changes.ts), [tar reader](server/artifact.ts) | `node --test tests/upstream.test.ts`                            |
| Parse a lockfile or add a downstream input | [Index guide](docs/index.md), [builder](scripts/index.ts), [manifest](data/locks.sources.json)                 | `node --test tests/locks.test.ts`                               |
| Change profile selection or sharing        | [Analyzer](server/analyze.ts), [shared types](server/passport.ts), [graphics](server/share.ts)                 | `node --test tests/passport.test.ts`                            |
| Improve cancellation, caching or retries   | [Service](server/service.ts), [transport](server/source.ts)                                                    | `node --test tests/resilience.test.ts`                          |
| Change the interface or translation        | [Landing page](web/Home.tsx), [results](web/Result.tsx), [graph](web/Journey.tsx), [UI helpers](web/ui.tsx)    | `pnpm build` then `pnpm exec playwright test --project=desktop` |

Check [the architecture](docs/architecture.md) for the boundaries between these parts. Keep each change focused. Include a regression test that fails for the original behavior. For a correction to an existing route, identify a public PR, exact release, downstream commit, path and line if available. Submit sensitive findings through [the security process](SECURITY.md).

## Evidence changes

1. Explain the new fact the change would establish. Give a true match and a plausible counterexample such as a revert, a different archive or an unreachable lockfile entry.
2. Show how package identity, version, retained source, archive integrity and downstream resolution are checked. Keep incomplete candidates separate from verified totals. Do not install or execute analyzed code.
3. Use a small deterministic fixture for CI and give a public URL for an independent check. Tests that simulate a service outage belong under `tests/`. Featured examples come from the production analyzer.
4. Update the [evidence policy](docs/evidence.md) or [index guide](docs/index.md) alongside behavior changes. Describe any new limits, including how missing information is displayed.

### Refresh generated observations

Run only the steps relevant to your change. The networked index commands need Git 2.49+ and access to public GitHub repositories. A full refresh is substantial. Avoid unrelated default-branch changes in small PRs.

```sh
node scripts/index.ts --verify
pnpm run index
pnpm examples
```

The first command audits the existing pinned inputs. The second resolves the manifest again and replaces the index only on success. If you edited the source list, refresh **before** verifying the new result. Use `node scripts/index.ts --resume` after an interruption. The last command rechecks the upstream samples, keeping earlier evidence on an interrupted check. To limit it to one matching path, use `pnpm examples 87`. Inspect `data/`, check the public witnesses and update dated counts and media together. Keep `.work/`, `.cache/` and `.env` private.

## Interface and release checks

Change both English and Simplified Chinese strings in the same PR. Keep source links keyboard-accessible, respect reduced motion and check narrow layouts. Use a desktop and a phone viewport, both themes, long labels, an empty result and a failed request. State what you tested.

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm exec playwright install chromium webkit
pnpm test:e2e
pnpm build:pages
pnpm test:pages
```

On minimal Linux images, Playwright's `install --with-deps chromium webkit` can also provision OS libraries. Browser tests use the production builds on local ports 4317 (Node) and 4318 (Pages). Run `pnpm format` to apply Biome's formatting and safe fixes, then review the diff. Production startup uses `pnpm start` on the same default port as development, so stop `pnpm dev` first.

`pnpm globe` regenerates the globe from packaged geography. After `pnpm build:pages`, `pnpm capture` uses port 4319 and regenerates actual screenshots, the walkthrough, exported evidence, PNG and SVG. Review the outputs before adding them to a PR. The [launch guide](docs/launch.md) identifies the reusable files.

For an optional test with real upstream data, run `pnpm test:pages:live` after the Pages build. It opens the static site on port 4320 and compares each browser scan to a Node replay of the same public responses. For the server, use `pnpm test:live` after building. It opens Chromium on port 4316 with an isolated report cache, traces a non-bundled public PR and a real account, then opens their share links in new browser contexts. It can use many GitHub requests. The regular tests run independently of external services.

## Sending a pull request

Use the [PR template](.github/pull_request_template.md). Explain the user impact and any remaining gaps, include the smallest reproduction and list the checks you ran. Confirm that generated files have a corresponding source change. Contributions to original project code are accepted under the [MIT license](LICENSE). Attribute any third-party materials and document their terms in [the notices](THIRD_PARTY_NOTICES.md).
