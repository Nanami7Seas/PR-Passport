# Security policy

## Reporting a vulnerability

Open **Security → Report a vulnerability** in this GitHub repository. See [GitHub’s private reporting instructions](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately). If that option is unavailable, open a public issue asking for a private contact. Keep technical details private until a maintainer can respond.

Please include the affected commit or release, deployment method, expected behavior and observed impact. Give the smallest safe reproduction you can run on your own instance. Redact credentials, cookies, private repositories and personal data. If a token has been exposed, revoke it promptly and review its use.

Public evidence corrections belong in the **Evidence report** issue form. Treat disclosure of private information or a way to compromise other users as a security report.

## Supported code

Security fixes target the current default branch. Use its latest reviewed revision and a supported, patched Node.js runtime. For container deployments, rebuild with a fresh base image and redeploy after updates.

## Static site and public data

- The browser reads only public evidence directly from GitHub and npm. Never paste access tokens into the query field, share URLs, issue reports or workflow templates. No login, analytics endpoint or external proxy is required.
- Route fragments stay out of the Pages request path. They may remain in browser history or be included when you share a link. GitHub and npm receive the requests needed for your scan. Featured examples and downloaded images contain public identifiers. Review any exported material before sharing it.
- The analysis worker retains data in memory for the current tab. Language and appearance preferences use local storage. The study command has a separate local cache under `.work/study/` containing public API responses. Restrict local access and remove the cache after analysis. Never attach it to an issue.
- Report incorrect public evidence through the evidence form. For removal requests involving personal information, use the private contact procedure above. Maintainers should review requests promptly, remove affected example data and regenerate linked assets when appropriate.
- Keep deployment permissions limited to trusted revisions. Only install a profile refresh workflow from a reviewed commit, in a repository you control. Review all updates before changing the pinned revision.

## Boundaries for operators

- All inputs and reports are public by design. Never use a token with access to private repositories. A fine-grained token limited to public repositories with read-only access is sufficient.
- Keep secrets in server runtime configuration. Exclude them from URLs, frontend variables, Docker build arguments, CI jobs for contributions, diagnostic logs and screenshots.
- Use TLS and set the canonical origin. Restrict direct access to the Node port, limit requests at the edge and run the service as an unprivileged user. The service needs write access only to a dedicated cache directory.
- Treat upstream Git, npm and lockfile data as untrusted. Never install or execute analyzed packages. Limit outbound access to the hosts listed in the [deployment guide](docs/deployment.md).
- Treat query paths, reports and proxy logs as data about visitor interests. Restrict access and set a retention policy. A cached report can outlive an upstream edit or deletion.

Repository owners can [enable private vulnerability reporting](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configure-for-a-repository) before launch.
