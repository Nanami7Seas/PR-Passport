import type { Event } from '../server/passport.ts'
import { asset, pages } from './paths.ts'
import type { Explorer } from './ui.tsx'

export interface Budget {
  type: 'budget'
  remaining: number
  resetAt?: string
}
export type ScanEvent = Event | Budget | { type: 'catalog'; info: Explorer }
export interface ScanRequest {
  path: string
  fresh: boolean
  version: string
  exampleHash?: string
}

export async function loadInfo(name: 'explore' | 'coverage') {
  const res = await fetch(pages ? asset(`data/${name}.json`) : `/api/${name}`, {
    signal: AbortSignal.timeout(10000),
    credentials: 'omit',
    cache: 'no-cache',
  })
  if (!res.ok) throw new Error('Index unavailable')
  return res.json()
}
type Catalog = Omit<Explorer, 'examples'> & {
  version: string
  examples: Array<Explorer['examples'][number] & { sha256: string }>
}
let catalog: Promise<Catalog> | undefined
let pending = false
export function explore(fresh = false) {
  // A tab may outlive a Pages deployment. Retry must acquire the new manifest
  // version, while simultaneous reads should still share a single request.
  if (!catalog || (fresh && !pending)) {
    pending = true
    catalog = loadInfo('explore')
      .catch((error) => {
        catalog = undefined
        throw error
      })
      .finally(() => {
        pending = false
      })
  }
  return catalog
}

let worker: Worker | undefined
async function local(path: string, fresh: boolean, signal: AbortSignal, notify: (event: ScanEvent) => void) {
  const info = await explore(fresh)
  signal.throwIfAborted()
  notify({ type: 'catalog', info })
  const { version, examples } = info
  const exampleHash = examples.find((item) => item.path === path)?.sha256
  worker ??= new Worker(new URL('./scan.worker.ts', import.meta.url), { type: 'module' })
  const active = worker
  await new Promise<void>((resolve, reject) => {
    function stop() {
      active.terminate()
      if (worker === active) worker = undefined
    }
    function finish(error?: unknown) {
      active.onmessage = null
      active.onerror = null
      signal.removeEventListener('abort', cancel)
      if (error) {
        stop()
        reject(error)
      } else resolve()
    }
    function cancel() {
      finish(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
    active.onerror = () => finish(new Error('Worker failed'))
    active.onmessage = ({ data }: MessageEvent<ScanEvent>) => {
      notify(data)
      if (data.type === 'error' || data.type === 'result') finish()
    }
    active.postMessage({ path, fresh, version, exampleHash } satisfies ScanRequest)
  })
}

export async function scan(
  path: string,
  fresh: boolean,
  signal: AbortSignal,
  notify: (event: ScanEvent) => void,
) {
  if (pages) return local(path, fresh, signal, notify)
  const response = await fetch(`/api/scan${path}${fresh ? '?refresh=1' : ''}`, { signal })
  const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader()
  if (!reader || !response.ok) throw new Error('No response stream')
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    signal.throwIfAborted()
    if (done) throw new Error('Incomplete scan')
    buffer += value
    const parts = buffer.split('\n')
    buffer = parts.pop() ?? ''
    for (const part of parts) {
      const event = JSON.parse(part) as Event
      notify(event)
      if (event.type !== 'progress') return
    }
  }
}
