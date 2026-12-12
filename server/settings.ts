import { existsSync } from 'node:fs'
import { validRepo } from './passport.ts'

export function loadSettings() {
  if (existsSync('.env')) process.loadEnvFile()
  const port = Number(process.env.PORT || 4173)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')
  const host = process.env.HOST || '127.0.0.1'
  const origin = new URL(process.env.PUBLIC_ORIGIN || `http://localhost:${port}`)
  if (
    !['https:', 'http:'].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  )
    throw new Error('Invalid PUBLIC_ORIGIN')
  const repository = process.env.REPOSITORY_URL?.replace(/\/$/, '')
  if (repository && (!repository.startsWith('https://github.com/') || !validRepo(repository.slice(19))))
    throw new Error('Invalid REPOSITORY_URL')
  return { port, host, origin: origin.origin, repository, dir: process.env.CACHE_DIR || '.cache' }
}
