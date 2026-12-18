import { sha256 } from '@noble/hashes/sha2.js'
import { hex } from './codec'
import type { Link } from './socket'

export async function imageFrom(file: File): Promise<Uint8Array<ArrayBuffer>> {
  if (file.size === 0 || file.size > 0x1f0000) {
    throw Error('The file must be between 1 and 2,031,616 bytes.')
  }
  const image = new Uint8Array(await file.arrayBuffer())
  if (image[0] !== 0xe9) {
    throw Error('Select an ESP32 application binary.')
  }
  return image
}

export async function upload(
  link: Pick<Link, 'exchange' | 'ok' | 'interrupt'>,
  image: Uint8Array<ArrayBuffer>,
  progress: (offset: number) => void,
): Promise<void> {
  await link.ok('AT+OTABEGIN=' + String(image.length) + ',"' + hex(sha256(image)) + '"')
  try {
    for (let pos = 0; pos < image.length; pos += 4096) {
      const bytes = image.subarray(pos, pos + 4096)
      const header = 'AT+OTAWRITE=' + String(pos) + ',' + String(bytes.length)
      const ready = (await link.exchange(header)).replace(/\r\n?/gu, '\n')
      if (ready !== '>' && ready !== header + '\n>') {
        throw Error('The adapter rejected a firmware block.')
      }
      await link.ok(bytes)
      progress(pos + bytes.length)
    }
    await link.ok('AT+OTACOMMIT')
  } catch (e) {
    link.interrupt()
    throw e
  }
}
