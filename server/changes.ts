import { parse, type Token } from 'acorn'
import { equalBytes, hex } from './bytes.ts'
import { DataError } from './model.ts'

export async function blobId(file: Uint8Array) {
  const header = new TextEncoder().encode(`blob ${file.length}\0`)
  const data = new Uint8Array(header.length + file.length)
  data.set(header)
  data.set(file, header.length)
  return hex(await crypto.subtle.digest('SHA-1', data))
}

interface Statement {
  key: string
  line: number
  first: string
  last: string
}

// Compare complete top-level statements. Removing whitespace with a regex
// would also erase meaningful spaces inside strings and regular expressions.
function statements(file: Uint8Array): Statement[] {
  if (file.length > 192 * 1024) throw new DataError('too-large')
  const tokens: Token[] = []
  const inserted = new Set<number>()
  try {
    const code = new TextDecoder('utf-8', { fatal: true }).decode(file)
    const program = parse(code, {
      ecmaVersion: 'latest',
      sourceType: 'module',
      locations: true,
      onToken: (token) => {
        if (tokens.length >= 32_768) throw new DataError('too-large')
        tokens.push(token)
      },
      onInsertedSemicolon: (pos) => inserted.add(pos),
    })
    let i = 0
    return program.body.map((node) => {
      const parts = []
      while (i < tokens.length && tokens[i].start < node.end) {
        const token = tokens[i++]
        parts.push(code.slice(token.start, token.end))
        // A line break after "return" can change the meaning of a program.
        if (inserted.has(token.end)) parts.push(null)
      }
      return {
        key: JSON.stringify(parts),
        line: node.loc?.start.line ?? 1,
        first: JSON.stringify(parts.slice(0, 6)),
        last: JSON.stringify(parts.slice(-6)),
      }
    })
  } catch (error) {
    if (error instanceof DataError) throw error
    throw new DataError('mismatch')
  }
}

function sequence(rows: Statement[]) {
  // JSON strings escape newlines, so boundaries between statements are unique.
  return `\n${rows.map((row) => row.key).join('\n')}\n`
}

/** Locate the entire changed span once, outside comments, in the published source. */
export function retainedLine(before: Uint8Array, merged: Uint8Array, published: Uint8Array) {
  if (equalBytes(published, before)) throw new DataError('reverted')
  const old = statements(before)
  const next = statements(merged)
  const release = statements(published)
  let left = 0
  let right = 0
  const common = Math.min(old.length, next.length)
  while (left < common && old[left].key === next[left].key) left++
  while (right < common - left && old[old.length - 1 - right].key === next[next.length - 1 - right].key)
    right++
  const removed = old.slice(left, old.length - right)
  const changed = next.slice(left, next.length - right)
  if (!changed.length) throw new DataError('mismatch')
  const replacement = sequence(changed)
  const previous = sequence(old)
  const result = sequence(release)
  if (previous.includes(replacement)) throw new DataError('mismatch')
  const match = result.indexOf(replacement)
  // Extra statements can break up restored code. A surviving ordered copy
  // of the old statements is ambiguous even when the new code occurs too.
  let restored = 0
  for (const row of release) {
    if (removed[restored]?.key !== row.key) continue
    if (++restored === removed.length) throw new DataError(match === -1 ? 'reverted' : 'mismatch')
  }
  if (match === -1 || result.lastIndexOf(replacement) !== match) throw new DataError('mismatch')
  const index = result.slice(0, match).split('\n').length - 1
  // A common call such as log() could be independently introduced elsewhere.
  // Anchor to the nearest six tokens on each side. The body of the next
  // declaration can legitimately change without moving this contribution.
  const preceding = next[left - 1]?.last
  const following = next[next.length - right]?.first
  const insertion = removed.length === 0
  if (!insertion) {
    for (const rows of [old, next, release]) {
      if (
        (preceding && rows.filter((row) => row.last === preceding).length !== 1) ||
        (following && rows.filter((row) => row.first === following).length !== 1)
      )
        throw new DataError('mismatch')
    }
  }
  if (
    ((left || insertion) && release[index - 1]?.last !== preceding) ||
    ((right || insertion) && release[index + changed.length]?.first !== following)
  )
    throw new DataError('mismatch')
  // For a pure insertion there is no deleted text to check for a revert.
  // Its original gap must be unique and disappear from the released file.
  if (insertion) {
    for (const rows of [old, release]) {
      for (let i = 0; i <= rows.length; i++) {
        if (rows === old && i === left) continue
        if (rows[i - 1]?.last === preceding && rows[i]?.first === following) throw new DataError('mismatch')
      }
    }
  }
  return release[index].line
}
