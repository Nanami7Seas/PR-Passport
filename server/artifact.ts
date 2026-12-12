import { gunzip } from './bytes.ts'
import { DataError } from './model.ts'

const block = 512
const maxUnpacked = 16 * 1024 * 1024

function octal(field: Uint8Array) {
  const value = String.fromCharCode(...field)
    .replace(/[\0 ]+$/, '')
    .trimStart()
  if (!/^[0-7]+$/.test(value)) throw new DataError('invalid')
  return Number.parseInt(value, 8)
}

const utf8 = new TextDecoder('utf-8', { ignoreBOM: true })
function text(field: Uint8Array) {
  const end = field.indexOf(0)
  if (end >= 0 && field.subarray(end).some(Boolean)) throw new DataError('invalid')
  const value = utf8.decode(end < 0 ? field : field.subarray(0, end))
  if (value.includes('\uFFFD')) throw new DataError('invalid')
  return value
}

// Deliberately accept only standard ustar files and directories. An extended
// header or link can change which path a subsequent record actually represents.
function readTar(data: Uint8Array) {
  const files = new Map<string, Uint8Array>()
  let offset = 0
  for (let entries = 0; offset + block <= data.length; entries++) {
    if (entries > 4096) throw new DataError('too-large')
    const header = data.subarray(offset, offset + block)
    if (!header.some(Boolean)) {
      if (data.length - offset < 2 * block || data.subarray(offset).some(Boolean))
        throw new DataError('invalid')
      return files
    }
    let sum = 0
    for (let i = 0; i < block; i++) sum += i >= 148 && i < 156 ? 32 : header[i]
    if (sum !== octal(header.subarray(148, 156))) throw new DataError('invalid')
    if (String.fromCharCode(...header.subarray(257, 265)) !== 'ustar\x0000')
      throw new DataError('unsupported-archive')
    const prefix = text(header.subarray(345, 500))
    const path = (prefix ? `${prefix}/` : '') + text(header.subarray(0, 100))
    const size = octal(header.subarray(124, 136))
    const kind = header[156]
    offset += block
    if (kind === 53 && size === 0) continue // Directory
    if (kind !== 0 && kind !== 48) throw new DataError('unsupported-archive')
    if (
      !path.startsWith('package/') ||
      path.includes('\\') ||
      path.split('/').some((part) => !part || part === '.' || part === '..')
    )
      throw new DataError('invalid')
    const relative = path.slice('package/'.length)
    if (files.has(relative) || offset + size > data.length) throw new DataError('invalid')
    files.set(relative, data.subarray(offset, offset + size))
    offset += Math.ceil(size / block) * block
  }
  throw new DataError('invalid')
}

/** Verify the archive before reading any member. Nothing is installed, written or executed. */
export async function publishedFiles(
  archive: Uint8Array,
  name: string,
  version: string,
  integrity: string,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted()
  const digest = await crypto.subtle.digest('SHA-512', new Uint8Array(archive))
  const base64 = btoa(String.fromCharCode(...new Uint8Array(digest)))
  if (`sha512-${base64}` !== integrity) throw new DataError('mismatch')
  const files = readTar(await gunzip(archive, maxUnpacked, signal))
  const manifest = files.get('package.json')
  if (!manifest || manifest.length > 1024 * 1024) throw new DataError('invalid')
  let pkg: { name: string; version: string }
  try {
    pkg = JSON.parse(utf8.decode(manifest))
  } catch {
    throw new DataError('invalid')
  }
  if (pkg?.name !== name || pkg.version !== version) throw new DataError('mismatch')
  return files
}
