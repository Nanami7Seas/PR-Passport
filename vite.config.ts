import { defineConfig } from 'vite'
import { pagesAddress } from './scripts/pages-links.ts'
import { validRepo } from './server/passport.ts'

export default defineConfig(({ mode }) => {
  const pages = mode === 'pages'
  const slug = process.env.GITHUB_REPOSITORY ?? ''
  const repo = validRepo(slug) ? slug : ''
  const site = repo ? pagesAddress(repo) : undefined
  const base = pages ? (process.env.PAGES_BASE ?? site?.pathname ?? '/PR-Passport/') : '/'
  if (!/^\/(?:[\w.-]+\/)*$/.test(base) || base.split('/').some((p) => p === '.' || p === '..'))
    throw new Error('PAGES_BASE must be a root-relative directory with a trailing slash')
  const sha = process.env.GITHUB_SHA ?? ''
  return {
    base,
    appType: pages ? 'mpa' : 'spa',
    define: {
      'import.meta.env.REPOSITORY': JSON.stringify(pages && repo ? `https://github.com/${repo}` : ''),
      'import.meta.env.BUILD_REF': JSON.stringify(pages && /^[a-f0-9]{40}$/.test(sha) ? sha : ''),
    },
    plugins: pages
      ? [
          {
            name: 'passport-pages',
            transformIndexHtml() {
              const tags = [
                {
                  tag: 'meta',
                  injectTo: 'head-prepend' as const,
                  attrs: {
                    'http-equiv': 'Content-Security-Policy',
                    content:
                      "default-src 'self'; connect-src 'self' https://api.github.com https://registry.npmjs.org https://raw.githubusercontent.com; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'",
                  },
                },
                { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' } },
                {
                  tag: 'meta',
                  attrs: {
                    property: 'og:title',
                    content: 'PR Passport · Find out how far your code traveled',
                  },
                },
                {
                  tag: 'meta',
                  attrs: {
                    property: 'og:description',
                    content:
                      'Follow your merged pull requests through npm releases to the projects that locked them.',
                  },
                },
                { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
              ]
              if (site)
                tags.push({
                  tag: 'meta',
                  attrs: { property: 'og:image', content: `${site.origin}${base}cover.png` },
                })
              return tags
            },
          },
        ]
      : [],
    build: {
      outDir: pages ? 'dist-pages' : 'dist',
      target: 'es2022',
      license: { fileName: 'licenses.txt' },
      rolldownOptions: {
        onLog(level, log, handler) {
          // Lucide also supports React Server Components. This bundle only runs in the browser.
          if (
            log.code === 'MODULE_LEVEL_DIRECTIVE' &&
            log.message.includes('"use client"') &&
            log.message.includes('lucide-react/')
          )
            return
          handler(level, log)
        },
      },
    },
    server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.cache/**', '**/.work/**'] } },
  }
})
