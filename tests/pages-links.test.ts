import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { pagesAddress, replaceLink } from '../scripts/pages-links.ts'

test('one project directory for the deployed assets and both README entry points', async () => {
  const site = pagesAddress('A-team/PR_Passport')
  assert.equal(site.href, 'https://a-team.github.io/PR_Passport/')
  const root = pagesAddress('A-team/A-team.github.io')
  assert.equal(root.href, 'https://a-team.github.io/')
  for (const bad of ['team/..', 'org/a/b', 'site.org', 'user//x', 'url/bad?x'])
    assert.throws(() => pagesAddress(bad))
  for (const file of ['README.md', 'README.zh-CN.md']) {
    const source = await readFile(file, 'utf8')
    const linked = replaceLink(source, site)
    assert.match(linked, /\*\*\]\(https:\/\/a-team\.github\.io\/PR_Passport\/\)/)
    assert.equal(replaceLink(linked, site), linked)
    assert.equal(replaceLink(linked, root), replaceLink(source, root))
  }
})
