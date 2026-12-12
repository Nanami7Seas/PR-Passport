import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { RecordSet } from './passport.ts'

export function store(dir: string) {
  const name = (key: string) => join(dir, `${createHash('sha256').update(`v1:${key}`).digest('hex')}.json`)
  async function prune() {
    const files = (await readdir(dir)).filter((n) => /^[a-f0-9]{64}\.json$/.test(n))
    if (files.length < 500) return
    const ages = await Promise.all(files.map(async (n) => ({ n, time: (await stat(join(dir, n))).mtimeMs })))
    for (const { n } of ages.sort((a, b) => a.time - b.time).slice(0, files.length - 450)) {
      await unlink(join(dir, n)).catch(() => {})
    }
  }
  return {
    async get(key: string): Promise<RecordSet | undefined> {
      try {
        const parsed = JSON.parse(await readFile(name(key), 'utf8')) as RecordSet
        if (
          typeof parsed.author === 'string' &&
          Array.isArray(parsed.issues) &&
          Array.isArray(parsed.pulls) &&
          parsed.pulls.every(
            (p) =>
              Array.isArray(p.issues) &&
              Array.isArray(p.packages) &&
              p.packages.every((pkg) => Array.isArray(pkg.releases)),
          ) &&
          Date.parse(parsed.checkedAt) > Date.now() - 30 * 86400000
        )
          return parsed
      } catch {
        /* Missing, unreadable and truncated entries are all cache misses. */
      }
    },
    async put(key: string, data: RecordSet) {
      const path = name(key)
      const temp = `${path}.${randomUUID()}.tmp`
      try {
        await mkdir(dir, { recursive: true })
        await writeFile(temp, JSON.stringify(data), { flag: 'wx' })
        await rename(temp, path)
        await prune()
      } catch {
        await unlink(temp).catch(() => {})
        console.warn('Report cache unavailable. Check CACHE_DIR permissions.')
      }
    },
  }
}
