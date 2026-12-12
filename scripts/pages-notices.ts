import { readFile, writeFile } from 'node:fs/promises'

// Vite collects the page's dependency licenses separately from the scan worker.
// The worker currently bundles one third-party package, Acorn.
const browserFile = 'dist-pages/licenses.txt'
const [notices, browser, project, acorn, metadata] = await Promise.all(
  [
    'THIRD_PARTY_NOTICES.md',
    browserFile,
    'LICENSE',
    'node_modules/acorn/LICENSE',
    'node_modules/acorn/package.json',
  ].map((file) => readFile(file, 'utf8')),
)
const { name, version, license } = JSON.parse(metadata)
let licenses = browser.trimEnd()
for (const [heading, body] of [
  ['PR Passport', project],
  [`${name} - ${version} (${license})`, acorn],
]) {
  if (!body.trim()) throw new Error(`Missing license text for ${heading}`)
  if (!licenses.includes(body.trim())) licenses += `\n\n## ${heading}\n\n${body.trim()}`
}
await writeFile(browserFile, `${licenses}\n`)
await writeFile('dist-pages/notices.txt', `${notices.trimEnd()}\n\n${licenses}\n`)
