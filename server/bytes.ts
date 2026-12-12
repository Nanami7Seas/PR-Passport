import { DataError } from './model.ts'

export function equalBytes(a: Uint8Array, b: Uint8Array) {
  return a.length === b.length && a.every((value, i) => value === b[i])
}

export function hex(buffer: ArrayBuffer) {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function sha256(bytes: Uint8Array<ArrayBuffer>) {
  return hex(await crypto.subtle.digest('SHA-256', bytes))
}

/** Limit actual bytes received, including when Content-Length is absent or compressed. */
export async function readBytes(
  stream: ReadableStream<Uint8Array> | null,
  limit: number,
  signal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!stream) throw new DataError('invalid')
  const reader = stream.getReader()
  const cancel = () => void reader.cancel().catch(() => {})
  signal?.addEventListener('abort', cancel, { once: true })
  const chunks: Uint8Array[] = []
  let n = 0
  try {
    while (true) {
      signal?.throwIfAborted()
      const { done, value } = await reader.read()
      signal?.throwIfAborted()
      if (done) break
      n += value.length
      if (n > limit) throw new DataError('too-large')
      chunks.push(value)
    }
    const bytes = new Uint8Array(n)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.length
    }
    return bytes
  } finally {
    signal?.removeEventListener('abort', cancel)
    await reader.cancel().catch(() => {})
  }
}

export async function gunzip(bytes: Uint8Array, limit: number, signal?: AbortSignal) {
  // Feed small blocks so one write cannot inflate the entire archive before
  // the output limit is checked. Never read tar members from a partial stream.
  let offset = 0
  const input = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      if (offset >= bytes.length) return controller.close()
      const end = Math.min(offset + 8192, bytes.length)
      controller.enqueue(new Uint8Array(bytes.subarray(offset, end)))
      offset = end
    },
  })
  try {
    const output = input.pipeThrough(new DecompressionStream('gzip'), { signal })
    return await readBytes(output, limit, signal)
  } catch (error) {
    signal?.throwIfAborted()
    if (error instanceof DataError) throw error
    throw new DataError('invalid')
  }
}
