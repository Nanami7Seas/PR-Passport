import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
// Small, in-memory test archives keep the tests independent of installed tar tools.
export function tgz(entries: [path: string, body: string, type?: string][]) {
  const blocks: Buffer[] = []
  for (const [path, body, type = '0'] of entries) {
    const content = Buffer.from(body)
    const header = Buffer.alloc(512)
    header.write(path)
    header.write(content.length.toString(8).padStart(11, '0'), 124)
    header.fill(32, 148, 156)
    header.write(type, 156)
    header.write('ustar\x0000', 257)
    const sum = header.reduce((total, byte) => total + byte, 0)
    header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148)
    blocks.push(header, content, Buffer.alloc((512 - (content.length % 512)) % 512))
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]))
}

export const sri = (archive: Buffer) => `sha512-${createHash('sha512').update(archive).digest('base64')}`
