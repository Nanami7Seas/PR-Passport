import { readFile, writeFile } from 'node:fs/promises'
import { validRepo } from '../server/passport.ts'

export function pagesAddress(slug: string) {
  if (!validRepo(slug)) throw new Error('Expected a public owner/repository pair')
  const [owner, name] = slug.split('/')
  const host = `${owner.toLowerCase()}.github.io`
  return new URL(name.toLowerCase() === host ? '/' : `/${name}/`, `https://${host}`)
}

export function replaceLink(source: string, site: URL) {
  const target =
    /(\[\*\*(?:Try PR Passport|在线体验 PR Passport)\*\*\]\()(?:#quick-start|#快速开始|https:\/\/[\w-]+\.github\.io\/(?:[\w.-]+\/)?)(\))/
  if (!target.test(source)) throw new Error('Expected a PR Passport link in each README')
  return source.replace(target, (_, prefix, suffix) => prefix + site.href + suffix)
}

if (import.meta.main) {
  const site = pagesAddress(process.argv[2] ?? '')
  const files = ['README.md', 'README.zh-CN.md']
  const content = await Promise.all(
    files.map(async (file) => replaceLink(await readFile(file, 'utf8'), site)),
  )
  await Promise.all(files.map((file, i) => writeFile(file, content[i])))
  console.log('Both README links now point to', site.href)
}
