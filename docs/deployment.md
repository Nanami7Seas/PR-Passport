# Deploy PR Passport

## GitHub Pages

The default target is a **public, free open-source project site**. GitHub Pages serves the static build using HTTPS. No server, API proxy, database, personal access token or paid domain is required. Scans run in a visitor's browser and read public data from GitHub and npm. The [Node edition](#optional-node-service) is available for private development and self-hosting.

### Test without publishing

Use Node 24.12 or a newer patched 24.x version with pnpm 11.25.0. Run these commands from the root of the checkout.

```sh
pnpm install --frozen-lockfile
pnpm build:pages
pnpm exec playwright install chromium webkit
pnpm test:pages
pnpm preview:pages
```

Open [the static preview](http://127.0.0.1:4318/PR-Passport/). Stop the preview with Ctrl+C before running the tests again. Serve the whole directory over HTTP on localhost or HTTPS elsewhere. Opening a file directly will block the worker. Use a modern browser with Web Crypto and DecompressionStream. Test your target browsers before release.

Local builds default to `/PR-Passport/`. CI reads `GITHUB_REPOSITORY` and `GITHUB_SHA` automatically. A repository named `octo/RouteLab` uses `/RouteLab/`, while `octo/octo.github.io` uses `/`. To serve a different path, export `PAGES_BASE=/demo/` for both build and preview, including both slashes. The [Vite base](https://vite.dev/guide/static-deploy.html#github-pages) applies to workers, fonts, images, share links, data and legal notices.

### Publish an authorized public repository

1. Review the [license inventory](licenses.md), [security policy](../SECURITY.md), [release checks](verification.md) and the repository's public files. Only the project owner should authorize making a repository public. Keep the default branch named `main`.
2. Under **Settings → Pages → Build and deployment**, choose **GitHub Actions**. Restrict the `github-pages` environment to `main`. The [official Pages workflow](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) needs Pages write and OIDC permissions on the deployment job. No personal secret is necessary.
3. On the public main branch, run **Actions → Publish PR Passport to GitHub Pages → Run workflow**. Leave refresh off to reproduce the bundled data. Future pushes run the [CI checks](../.github/workflows/ci.yml) before calling [the same Pages workflow](../.github/workflows/pages.yml). Pull requests get read-only checks with no deployment job.
4. Open the deployment URL in a private window. Confirm the four examples, try a non-featured PR, refresh a deep link, download a card and open `notices.txt`. Inspect the coverage date. A shared URL may change when rechecked. Crawlers see a common cover, so attach a downloaded PNG for a personal preview.
5. Once the domain works, run `pnpm pages:links OWNER/REPOSITORY` with the real slug. Review and include the two local README edits in the next approved change. The script sets the primary links to the verified site. It never pushes or creates a repository. Set the repository's About website to the same URL.

### Updates, cost and recovery

- GitHub Free includes [Pages on public repositories](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits). The published site must fit in 1 GB and monthly bandwidth has a 100 GB soft limit. This project site is for a free tool and documentation. Check the terms again before changing its purpose. Pages prohibits hosting a site primarily offering commercial SaaS or facilitating commercial transactions.
- Workflows only run in public repositories and use [standard GitHub-hosted runners](https://docs.github.com/en/billing/concepts/product-billing/github-actions). No larger runners, paid caches, LFS or Packages are required. The only uploaded build is the Pages artifact with one-day retention. The project never configures a payment method or upgrades a plan. If GitHub throttles usage, reduce refresh frequency or pause the workflow. Public runners and quota rules can change.
- The [weekly refresh](../.github/workflows/refresh-index.yml) resolves the [source list](../data/locks.sources.json) at 04:37 UTC each Monday, verifies the build and deploys it as a unit. Only a successful build replaces the published files. Check the Actions history for failures. GitHub may [delay or disable schedules](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) in inactive repositories.
- Weekly data is published as static files. It does not modify Git. A normal main-branch deployment restores the versioned repository snapshot. Run the manual workflow with refresh enabled to resolve current refs again. Refresh the four upstream examples separately when needed. See [the index guide](index.md).
- If an update fails, check the first failing fetch or digest. Fix the source or retry with the previous published version still in place. For a bad deployment, publish a reviewed revert on main or rerun the last known good non-refresh workflow. Verify the public URL and a stored evidence link afterward.
- The static site has no central store for live results. [Anonymous GitHub limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) apply to visitors by network address. Respect reset times. Saved examples remain available when upstream APIs fail. [Profile cards](profile-card.md) can refresh in their owner's public repository.

## Optional Node service

Run one Node process behind an HTTPS proxy for server-rendered dynamic image endpoints, persistent report caching or a server-side read-only token. The repository includes the lockfile index, examples and fonts. No external database is required.

## Docker

Run these commands from the repository root. The first run needs network access to Docker Hub and the npm registry.

```sh
docker build --pull --tag pr-passport:local .
docker run --rm --name pr-passport --read-only --mount type=volume,src=passport-cache,dst=/app/.cache --publish 127.0.0.1:4173:4173 pr-passport:local
```

Open [localhost:4173](http://localhost:4173). The image uses Node 24 on Debian slim and runs as the unprivileged `node` user. Its named volume survives container replacement. For bind mounts, give UID 1000 write access to the cache directory. Keep the application files read-only.

For a persistent service, stop the local test container before reusing its port. Set `PUBLIC_ORIGIN` to the external HTTPS origin. Replace the example domain and configure a reverse proxy before sharing links.

```sh
docker run --detach --name passport-web --restart unless-stopped \
  --read-only --mount type=volume,src=passport-cache,dst=/app/.cache \
  --publish 127.0.0.1:4173:4173 \
  --env PUBLIC_ORIGIN=https://passport.example.org pr-passport:local
```

To pass a token, add `--env GITHUB_TOKEN` before the image name with the variable already set in the host environment. Keep credentials out of build arguments. Docker excludes `.env` from the build context.

## Node.js

Use a patched Node 24 release (at least 24.12.0). The CI baseline is Node 24.22.3 with pnpm 11.25.0. Run the server from the checkout root as an unprivileged user.

```sh
npm install --global --ignore-scripts pnpm@11.25.0
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

For a process supervisor, set the working directory to the release root and the command to `node server/main.ts`. Keep `dist/`, `server/`, `assets/fonts/`, `data/`, `package.json`, `LICENSE`, `THIRD_PARTY_NOTICES.md` and the production dependencies together. Install dependencies for the target OS and CPU. The PNG renderer uses a native module.

## Configuration

Pass variables to the running process or copy [`.env.example`](../.env.example) to `.env` in the checkout root. Restart after changes. Keep server secrets out of `VITE_*` variables.

| Variable         | Default                                      | Purpose                                                                                                      |
| ---------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `HOST`           | `127.0.0.1` locally, `0.0.0.0` inside Docker | Listen address. Keep the port private behind the proxy.                                                      |
| `PORT`           | `4173`                                       | HTTP port. If changed, update the container port mapping or proxy target accordingly.                        |
| `PUBLIC_ORIGIN`  | `http://localhost:<PORT>`                    | Canonical origin for sharing. Use HTTPS at the domain root, with no subpath, credentials, query or fragment. |
| `REPOSITORY_URL` | unset                                        | Optional source link in the form `https://github.com/OWNER/REPO`.                                            |
| `GITHUB_TOKEN`   | unset                                        | Optional server-side GitHub REST credential.                                                                 |
| `CACHE_DIR`      | `.cache`, or `/app/.cache` inside Docker     | Dedicated, writable directory outside the static site.                                                       |

GitHub allows [60 unauthenticated REST requests per hour per IP](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api). One scan can need multiple requests. Search also has its own limit. For a shared instance, create an expiring [fine-grained personal access token](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens) with **Public repositories (read-only)** and no extra permissions. Never grant access to private repositories.

## Networking

Allow outbound HTTPS to `api.github.com`, `raw.githubusercontent.com` and `registry.npmjs.org` for live scans. For hosts that require an outbound proxy, export the proxy settings **before Node starts**. The application's own `.env` loader runs later.

```sh
HTTPS_PROXY=http://proxy.example.org:8080 NO_PROXY=localhost,127.0.0.1 node --use-env-proxy server/main.ts
```

For containers, pass `NODE_USE_ENV_PROXY=1`, `HTTPS_PROXY` and `NO_PROXY=localhost,127.0.0.1` as runtime environment variables. See [Node’s proxy support](https://nodejs.org/download/release/v24.22.3/docs/api/http.html#built-in-proxy-support).

Forward all paths and query strings. Scans stream newline-delimited JSON at `/api/scan/…` and can take 75 seconds. Disable caching, buffering and compression of these responses at every proxy. Allow enough time for the final event. The following locations go inside an existing NGINX HTTPS server block on the Docker host.

```nginx
location /api/scan/ {
    proxy_pass http://127.0.0.1:4173;
    proxy_http_version 1.1;
    proxy_buffering off;
    proxy_cache off;
    gzip off;
    proxy_read_timeout 100s;
}
location / {
    proxy_pass http://127.0.0.1:4173;
    proxy_read_timeout 100s;
}
```

Set per-client request limits at the edge. Each application process shares a budget of six concurrent scans and 20 new scans per minute. Multiple replicas have independent budgets and caches. Avoid logging full lookup paths if visitor searches should stay out of access logs.

## Check the service

From a second terminal, test the health probe, a real bundled report and the native PNG renderer.

```sh
curl -fsS http://127.0.0.1:4173/healthz
curl -fsSN http://127.0.0.1:4173/api/scan/pr/alexeyraspopov/picocolors/87
curl -fsSI http://127.0.0.1:4173/image/pr/alexeyraspopov/picocolors/87.png
```

Expect `ok: true`, a final stream event with `"type":"result"` and a PNG content type. A scan can return HTTP 200 and finish with an error event. Check the final line. Try a different public PR to test outbound connectivity. Open a copied result link in a private window and confirm its image URL uses the public domain.

## Operations

- **Manage storage.** Live reports are normally fresh for six hours. Interrupted reports can be retried after a minute. On upstream failures, an older report may be shown for up to 30 days from its check time. That limit controls reuse. Files may remain on disk until the cache reaches 500 entries and prunes older reports. Rotate the dedicated cache directory with the process stopped if you need stricter retention. Bundled examples are separate, dated files.
- **Update data.** Use a full development checkout with Git 2.49 or later to refresh pinned downstream snapshots via `pnpm index`, verify them with `pnpm index --verify`, then run `pnpm examples`. Review changes under `data/` and run tests before rebuilding. The production container only reads the bundled data.
- **Upgrade safely.** Build a new image with `--pull` and a distinct tag. Keep the previous image until the new process passes the checks above. To roll back, start the previous image with its matching configuration and a separate cache if formats differ.
- **Watch GitHub compatibility.** The PR lookup uses REST `2022-11-28` for the merged commit SHA. [GitHub lists 10 March 2028 as the end of support](https://docs.github.com/en/rest/about-the-rest-api/api-versions). Check for an upgraded release before then.
