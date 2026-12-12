import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { parse } from 'yaml'
import { profileRoute, updateCard } from '../scripts/profile-card.ts'
import { cardArtwork, passportNumber } from '../server/card.ts'
import { focusQuery, fromPath } from '../server/passport.ts'
import { examples } from '../server/service.ts'
import { card } from '../server/share.ts'

const report = examples.find((p) => p.pulls[0].number === 87)
assert.ok(report)
const params = focusQuery(report, { routeIndex: 0, lockIndex: 1 })
const route = `${report.path}?${params}`
const site = 'https://passport-test.github.io/PR-Passport/'
const url = `${site}#${route}`

test('profile links keep the exact release, snapshot, and project site path', () => {
  const target = fromPath(report.path)
  const query = new URLSearchParams(params)
  assert.deepEqual(profileRoute(url), { target, query, base: `${site}data/` })
  assert.deepEqual(profileRoute(route), { target, query, base: undefined })
  assert.deepEqual(profileRoute('/u/calvintwr').target, { kind: 'user', login: 'calvintwr' })
  for (const input of [
    'https://evil.example/#/u/user',
    'https://x.github.io.evil.example/#/u/user',
    'https://secret@x.github.io/#/u/user',
    'https://x.github.io/?token=test#/u/user',
    'https://x.github.io/#//evil',
    'https://x.github.io/#/u/user?token=test',
    '/u/user?via=one&via=two',
    '/pr/invalid',
  ])
    assert.throws(() => profileRoute(input), { code: 'invalid' })
})

test('the profile updater keeps the last card on interruption or loss of the exact route', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'passport-card-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const dest = join(dir, 'pr-passport.svg')
  const query = new URLSearchParams(params)
  assert.equal(await updateCard(dest, report, query), true)
  const expected = card(report, query)
  assert.equal(await readFile(dest, 'utf8'), expected)
  assert.ok(expected.includes(report.coverage.updatedAt.slice(0, 10)))
  assert.ok(expected.includes(passportNumber(report, 0)))
  const hash = createHash('sha256').update(report.path).digest()
  assert.equal(cardArtwork(report, query, new Uint8Array(hash)), expected)
  assert.equal(await updateCard(dest, { ...report, checkedAt: '2030-01-01T00:00:00Z' }, query), false)
  const lost = structuredClone(report)
  lost.routes[0].locks.splice(1, 1)
  await assert.rejects(updateCard(dest, lost, query), { code: 'unavailable' })
  await assert.rejects(updateCard(dest, { ...report, previous: true }, query), { code: 'unavailable' })
  await assert.rejects(updateCard(dest, { ...report, issues: ['rate-limit'] }, query), {
    code: 'unavailable',
  })
  await assert.rejects(updateCard(dest, { ...report, routes: [] }, new URLSearchParams()), {
    code: 'unavailable',
  })
  assert.equal(await readFile(dest, 'utf8'), expected)
  assert.deepEqual(await readdir(dir), ['pr-passport.svg'])
})

test('the profile workflow pins dependencies and only writes to the profile after successful verification', async () => {
  const template = await readFile(new URL('../docs/profile-card.yml', import.meta.url), 'utf8')
  const sha = 'a'.repeat(40)
  const workflow = parse(
    template
      .replace('PASSPORT_REPOSITORY', 'passport-test/PR-Passport')
      .replace('PASSPORT_REVISION', sha)
      .replace('PASSPORT_URL', url),
  )
  assert.deepEqual(Object.keys(workflow.on).sort(), ['schedule', 'workflow_dispatch'])
  assert.deepEqual(workflow.permissions, { contents: 'read' })
  assert.equal(workflow.jobs.publish.needs, 'card')
  assert.deepEqual(workflow.jobs.publish.permissions, { contents: 'write' })
  const steps = workflow.jobs.card.steps
  assert.equal(steps[0].with.ref, sha)
  assert.equal(steps[0].with['persist-credentials'], false)
  for (const step of [...steps, ...workflow.jobs.publish.steps])
    if (step.uses) assert.match(step.uses, /@[a-f0-9]{40}$/)
  const verify = steps.findIndex((s: { env?: { PASSPORT: string } }) => s.env?.PASSPORT === url)
  assert.ok(verify > 0 && verify < steps.length - 1)
  assert.match(steps[verify].run, /node scripts\/profile-card\.ts "\$PASSPORT"/)
  assert.doesNotMatch(JSON.stringify(steps), /git push/)
  assert.match(workflow.jobs.publish.steps.at(-1).run, /git add -- pr-passport\.svg/)
})
