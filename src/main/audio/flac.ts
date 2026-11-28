// FLAC: Vorbis comments, read and written by our own code (no library).
//
// Minimal FLAC tag writer: replaces the Vorbis comment block and keeps
// everything else (STREAMINFO, seek tables, cue sheets, pictures, audio).
//
// Format reference: https://xiph.org/flac/format.html#metadata_block
// Every write goes through replaceViaTemp, so an error part-way never leaves
// a damaged file.

import { createReadStream, createWriteStream } from 'node:fs'
import { open, stat, type FileHandle } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { groupComments } from '../../shared/tag-fields'
import { replaceViaTemp } from './safe-write'
import type { TagHandler } from './types'

const STREAMINFO = 0
const PADDING = 1
const VORBIS_COMMENT = 4
const INVALID = 127
const MAX_BLOCK_LENGTH = 0xffffff // block lengths are 24-bit
const DEFAULT_PADDING = 4096

interface Block {
  type: number
  data: Buffer
}

interface FlacMetadata {
  /** An ID3v2 tag some tools put before the FLAC stream; kept as-is. */
  prefix: Buffer
  blocks: Block[]
  /** Byte offset where the audio frames start. */
  audioOffset: number
}

export interface VorbisComment {
  vendor: string
  /** "KEY=value" entries, in file order. */
  comments: string[]
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

/**
 * Reads exactly `length` bytes, however many reads that takes.
 *
 * @param fh - Open file to read from.
 * @param position - Byte offset to start at.
 * @param length - Number of bytes wanted.
 * @returns A buffer of exactly `length` bytes.
 * @throws If the file ends first (a truncated FLAC file).
 */
async function readExact(fh: FileHandle, position: number, length: number): Promise<Buffer> {
  const buf = Buffer.alloc(length)
  let done = 0
  while (done < length) {
    const { bytesRead } = await fh.read(buf, done, length - done, position + done)
    if (bytesRead === 0) throw new Error('The file ends unexpectedly. Is it a complete FLAC file?')
    done += bytesRead
  }
  return buf
}

/**
 * Reads a FLAC file's header: any ID3v2 tag in front, then every metadata
 * block up to the one marked last.
 *
 * @param fh - Open FLAC file.
 * @returns The ID3 prefix (possibly empty), the blocks in order, and where the audio starts.
 * @throws If the file isn't FLAC, is truncated, has an invalid block, or doesn't start with STREAMINFO.
 */
async function readMetadata(fh: FileHandle): Promise<FlacMetadata> {
  let pos = 0
  let prefix: Buffer = Buffer.alloc(0)
  let magic = await readExact(fh, 0, 4)

  if (magic.toString('latin1', 0, 3) === 'ID3') {
    const h = await readExact(fh, 0, 10)
    const size =
      ((h[6] & 0x7f) << 21) | ((h[7] & 0x7f) << 14) | ((h[8] & 0x7f) << 7) | (h[9] & 0x7f)
    const footer = h[5] & 0x10 ? 10 : 0
    pos = 10 + size + footer
    prefix = await readExact(fh, 0, pos)
    magic = await readExact(fh, pos, 4)
  }
  if (magic.toString('latin1') !== 'fLaC') throw new Error('Not a FLAC file (no "fLaC" marker).')
  pos += 4

  const blocks: Block[] = []
  for (;;) {
    const header = await readExact(fh, pos, 4)
    const isLast = (header[0] & 0x80) !== 0
    const type = header[0] & 0x7f
    const length = header.readUIntBE(1, 3)
    if (type === INVALID) throw new Error('The file has an invalid FLAC metadata block.')
    blocks.push({ type, data: await readExact(fh, pos + 4, length) })
    pos += 4 + length
    if (isLast) break
  }
  if (blocks[0]?.type !== STREAMINFO)
    throw new Error('The file is missing its FLAC STREAMINFO block.')
  return { prefix, blocks, audioOffset: pos }
}

/**
 * Decodes a VORBIS_COMMENT block (little-endian lengths, UTF-8 text).
 *
 * @param data - The block's contents, without its 4-byte header.
 * @returns The vendor string and the "KEY=value" comments in file order.
 * @throws If a length points past the end of the block (corrupt tags).
 */
export function parseVorbisComment(data: Buffer): VorbisComment {
  let o = 0
  /**
   * Claims the next `n` bytes of the block.
   *
   * @param n - Number of bytes.
   * @returns The offset where those bytes start.
   * @throws If fewer than `n` bytes are left.
   */
  const take = (n: number): number => {
    if (o + n > data.length) throw new Error('The file’s existing tags are corrupt.')
    const start = o
    o += n
    return start
  }
  const vendorLength = data.readUInt32LE(take(4))
  const vendor = data.toString('utf8', take(vendorLength), o)
  const count = data.readUInt32LE(take(4))
  const comments: string[] = []
  for (let i = 0; i < count; i++) {
    const length = data.readUInt32LE(take(4))
    comments.push(data.toString('utf8', take(length), o))
  }
  return { vendor, comments }
}

/**
 * Reads a FLAC file's Vorbis comments.
 *
 * @param path - Path of the FLAC file.
 * @returns The vendor and comments, or null if the file has no comment block.
 * @throws If the file isn't a readable FLAC file.
 */
export async function readFlacTags(path: string): Promise<VorbisComment | null> {
  const fh = await open(path, 'r')
  try {
    const { blocks } = await readMetadata(fh)
    const vc = blocks.find((b) => b.type === VORBIS_COMMENT)
    return vc ? parseVorbisComment(vc.data) : null
  } finally {
    await fh.close()
  }
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

/**
 * Encodes a VORBIS_COMMENT block (the inverse of {@link parseVorbisComment}).
 *
 * @param comment - The vendor string and "KEY=value" comments to store.
 * @returns The block's contents, without its 4-byte header.
 */
export function buildVorbisComment({ vendor, comments }: VorbisComment): Buffer {
  const parts: Buffer[] = []
  /**
   * Appends a string as a 32-bit little-endian byte length followed by its UTF-8 bytes.
   *
   * @param s - The string to append.
   */
  const pushString = (s: string): void => {
    const bytes = Buffer.from(s, 'utf8')
    const len = Buffer.alloc(4)
    len.writeUInt32LE(bytes.length)
    parts.push(len, bytes)
  }
  pushString(vendor)
  const count = Buffer.alloc(4)
  count.writeUInt32LE(comments.length)
  parts.push(count)
  for (const c of comments) pushString(c)
  return Buffer.concat(parts)
}

/**
 * Applies new tag values to an existing comment list. Entries with the same
 * key (case-insensitive, as the spec says) are replaced; others are kept in
 * order. An empty value removes the key without adding a new entry.
 *
 * @param comments - Existing "KEY=value" comments.
 * @param tags - New values by key.
 * @returns The updated comment list: kept entries first, then the new ones.
 */
export function mergeTags(comments: string[], tags: Record<string, string>): string[] {
  const keys = new Set(Object.keys(tags).map((k) => k.toUpperCase()))
  /**
   * Gets a comment's key for comparison.
   *
   * @param c - A "KEY=value" comment (malformed entries without "=" count as all key).
   * @returns The upper-cased key.
   */
  const keyOf = (c: string): string => {
    const eq = c.indexOf('=')
    return (eq < 0 ? c : c.slice(0, eq)).toUpperCase()
  }
  const kept = comments.filter((c) => !keys.has(keyOf(c)))
  const added = Object.entries(tags)
    .filter(([, v]) => v !== '')
    .map(([k, v]) => `${k.toUpperCase()}=${v}`)
  return [...kept, ...added]
}

/**
 * Encodes a FLAC header: the ID3 prefix, the `fLaC` marker and every block,
 * with only the final block flagged as last.
 *
 * @param prefix - ID3v2 tag to keep in front (may be empty).
 * @param blocks - Metadata blocks in order.
 * @returns The header bytes, to be followed by the audio frames.
 * @throws If a block is too large for FLAC's 24-bit length.
 */
function serializeHeader(prefix: Buffer, blocks: Block[]): Buffer {
  const parts: Buffer[] = [prefix, Buffer.from('fLaC', 'latin1')]
  blocks.forEach((b, i) => {
    if (b.data.length > MAX_BLOCK_LENGTH) throw new Error('A metadata block is too large for FLAC.')
    const header = Buffer.alloc(4)
    header[0] = (i === blocks.length - 1 ? 0x80 : 0) | b.type
    header.writeUIntBE(b.data.length, 1, 3)
    parts.push(header, b.data)
  })
  return Buffer.concat(parts)
}

/**
 * Writes Vorbis comment tags into a FLAC file, keeping the audio and every
 * other metadata block (pictures, seek tables, cue sheets, an ID3 prefix).
 * Reuses the old padding when the new tags fit, so the size barely changes;
 * the write is checked for the right size and done via {@link replaceViaTemp}.
 *
 * @param path - Path of the FLAC file.
 * @param tags - Values by key; an empty value removes that tag.
 * @returns Resolves once the file has been replaced.
 * @throws If the file isn't valid FLAC, its tags are corrupt, or the rewrite fails (the file is then unchanged).
 */
export async function writeFlacTags(path: string, tags: Record<string, string>): Promise<void> {
  const original = await stat(path)
  const fh = await open(path, 'r')
  let meta: FlacMetadata
  try {
    meta = await readMetadata(fh)
  } finally {
    await fh.close()
  }

  const existing = meta.blocks.find((b) => b.type === VORBIS_COMMENT)
  const current = existing
    ? parseVorbisComment(existing.data)
    : { vendor: 'setlistapp', comments: [] }
  const vorbis: Block = {
    type: VORBIS_COMMENT,
    data: buildVorbisComment({
      vendor: current.vendor,
      comments: mergeTags(current.comments, tags)
    })
  }

  // Keep block order; put the new comment where the old one was (or right
  // after STREAMINFO), drop old padding and add fresh padding at the end.
  const blocks: Block[] = []
  for (const b of meta.blocks) {
    if (b.type === PADDING) continue
    if (b.type === VORBIS_COMMENT) {
      if (!blocks.includes(vorbis)) blocks.push(vorbis)
      continue
    }
    blocks.push(b)
  }
  if (!blocks.includes(vorbis)) blocks.splice(1, 0, vorbis)

  // Reuse the space the old metadata took when the new tags fit, so the file
  // size barely changes; otherwise leave room for future edits.
  const oldMetadataSize = meta.audioOffset - meta.prefix.length - 4
  const newMetadataSize = blocks.reduce((n, b) => n + 4 + b.data.length, 0)
  const spare = oldMetadataSize - newMetadataSize - 4
  const paddingLength = spare >= 0 && spare <= MAX_BLOCK_LENGTH ? spare : DEFAULT_PADDING
  blocks.push({ type: PADDING, data: Buffer.alloc(paddingLength) })

  const header = serializeHeader(meta.prefix, blocks)
  const audioLength = original.size - meta.audioOffset

  await replaceViaTemp(path, async (tmp) => {
    const out = createWriteStream(tmp, { flags: 'wx' })
    out.write(header)
    await pipeline(createReadStream(path, { start: meta.audioOffset }), out)
    const written = await stat(tmp)
    if (written.size !== header.length + audioLength) {
      throw new Error(
        'The rewritten file came out the wrong size; the original was left unchanged.'
      )
    }
  })
}

/** FLAC files: Vorbis comments. */
export const flac: TagHandler = {
  /**
   * Reads a FLAC file's tags, grouped by key.
   *
   * @param path - Path of the FLAC file.
   * @returns Its tags and the codec "FLAC".
   * @throws If the file isn't a readable FLAC file.
   */
  async readTags(path) {
    return { tags: groupComments((await readFlacTags(path))?.comments ?? []), codec: 'FLAC' }
  },
  writeTags: writeFlacTags
}
