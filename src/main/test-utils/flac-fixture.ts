// Builds small, structurally valid FLAC files for tests. The "audio" is random
// bytes: the tag writer never decodes audio, it only has to copy it intact.

import { randomBytes } from 'node:crypto'
import { u32 } from '../audio/bytes'
import { buildVorbisComment } from '../audio/flac'

export const STREAMINFO = 0
export const PADDING = 1
export const VORBIS_COMMENT = 4
export const PICTURE = 6

/**
 * Builds a FLAC metadata block: 1-bit last flag, 7-bit type, 24-bit length, then the data.
 *
 * @param type - Block type (0 STREAMINFO, 1 PADDING, 4 VORBIS_COMMENT, 6 PICTURE…).
 * @param data - Block contents.
 * @param last - Whether this is the last metadata block.
 * @returns The block's bytes.
 */
export function block(type: number, data: Buffer, last = false): Buffer {
  const header = Buffer.alloc(4)
  header[0] = (last ? 0x80 : 0) | type
  header.writeUIntBE(data.length, 1, 3)
  return Buffer.concat([header, data])
}

/**
 * Builds STREAMINFO contents for 44.1 kHz, stereo, 16-bit, 10 seconds.
 *
 * @returns 34 bytes.
 */
export function streamInfo(): Buffer {
  const b = Buffer.alloc(34)
  b.writeUInt16BE(4096, 0)
  b.writeUInt16BE(4096, 2)
  let v = (44100n << 44n) | (1n << 41n) | (15n << 36n) | 441000n
  for (let i = 7; i >= 0; i--) {
    b[10 + i] = Number(v & 0xffn)
    v >>= 8n
  }
  return b
}

/**
 * Builds PICTURE contents for a tiny front-cover PNG, to check cover art is kept.
 *
 * @returns The block's contents.
 */
export function pictureBlockData(): Buffer {
  const mime = Buffer.from('image/png')
  const desc = Buffer.alloc(0)
  const image = Buffer.from('PNG-BYTES')

  return Buffer.concat([
    u32(3),
    u32(mime.length),
    mime,
    u32(desc.length),
    desc,
    Buffer.alloc(16),
    u32(image.length),
    image
  ])
}

export interface FixtureOptions {
  comments?: string[]
  vendor?: string
  picture?: boolean
  padding?: number
  id3?: boolean
  audio?: Buffer
}

/**
 * Builds a small FLAC file: STREAMINFO, optional tags, picture and padding,
 * optionally behind an ID3v2 tag, then random "audio" bytes.
 *
 * @param opts - What to include (see {@link FixtureOptions}).
 * @returns The whole file, and the audio bytes so tests can find them again.
 */
export function makeFlac(opts: FixtureOptions = {}): { file: Buffer; audio: Buffer } {
  const audio = opts.audio ?? randomBytes(4096)
  const blocks: [number, Buffer][] = [[STREAMINFO, streamInfo()]]
  if (opts.comments) {
    blocks.push([
      VORBIS_COMMENT,
      buildVorbisComment({
        vendor: opts.vendor ?? 'reference libFLAC 1.4.3',
        comments: opts.comments
      })
    ])
  }
  if (opts.picture) blocks.push([PICTURE, pictureBlockData()])
  if (opts.padding !== undefined) blocks.push([PADDING, Buffer.alloc(opts.padding)])

  const parts: Buffer[] = []
  if (opts.id3) {
    // ID3v2.4 header with a 20-byte (syncsafe) body.
    parts.push(Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 20]), Buffer.alloc(20, 0x41))
  }
  parts.push(Buffer.from('fLaC', 'latin1'))
  blocks.forEach(([type, data], i) => parts.push(block(type, data, i === blocks.length - 1)))
  parts.push(audio)
  return { file: Buffer.concat(parts), audio }
}

/**
 * Walks a FLAC file's metadata blocks.
 *
 * @param file - The whole file.
 * @param start - Where the `fLaC` marker is (after any ID3 tag).
 * @returns Each block's type, length and last flag, in order.
 */
export function listBlocks(
  file: Buffer,
  start = 0
): { type: number; length: number; last: boolean }[] {
  let pos = start + 4
  const out: { type: number; length: number; last: boolean }[] = []
  for (;;) {
    const last = (file[pos] & 0x80) !== 0
    const type = file[pos] & 0x7f
    const length = file.readUIntBE(pos + 1, 3)
    out.push({ type, length, last })
    pos += 4 + length
    if (last) return out
  }
}
