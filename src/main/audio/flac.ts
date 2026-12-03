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
import { id3v2Length } from './detect'
import { replaceViaTemp } from './safe-write'
import type { TagHandler } from './types'

// Metadata block types used here.
const STREAMINFO = 0
const PADDING = 1
const VORBIS_COMMENT = 4
const INVALID = 127
/** The largest block FLAC can store: block lengths are 24-bit. */
const MAX_BLOCK_LENGTH = 0xffffff
/** Padding left for later edits when the new tags don't fit the old space. */
const DEFAULT_PADDING = 4096

/** One metadata block: its type and contents (without its 4-byte header). */
interface Block {
  type: number
  data: Buffer
}

/** Everything in a FLAC file before the audio. */
interface FlacMetadata {
  /** An ID3v2 tag some tools put before the FLAC stream; kept as-is. */
  prefix: Buffer
  blocks: Block[]
  /** Byte offset where the audio frames start. */
  audioOffset: number
}

/** A VORBIS_COMMENT block's contents. */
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
 * @param file - Open file to read from.
 * @param position - Byte offset to start at.
 * @param length - Number of bytes wanted.
 * @returns A buffer of exactly `length` bytes.
 * @throws If the file ends first (a truncated FLAC file).
 */
async function readExact(file: FileHandle, position: number, length: number): Promise<Buffer> {
  const buffer = Buffer.alloc(length)
  let filled = 0
  while (filled < length) {
    const { bytesRead } = await file.read(buffer, filled, length - filled, position + filled)
    if (bytesRead === 0) throw new Error('The file ends unexpectedly. Is it a complete FLAC file?')
    filled += bytesRead
  }
  return buffer
}

/**
 * Reads a FLAC file's header: any ID3v2 tag in front, then every metadata
 * block up to the one marked last.
 *
 * @param file - Open FLAC file.
 * @returns The ID3 prefix (possibly empty), the blocks in order, and where the audio starts.
 * @throws If the file isn't FLAC, is truncated, has an invalid block, or doesn't start with STREAMINFO.
 */
async function readMetadata(file: FileHandle): Promise<FlacMetadata> {
  let position = 0
  let prefix: Buffer = Buffer.alloc(0)
  let marker = await readExact(file, 0, 4)

  if (marker.toString('latin1', 0, 3) === 'ID3') {
    position = id3v2Length(await readExact(file, 0, 10))
    prefix = await readExact(file, 0, position)
    marker = await readExact(file, position, 4)
  }
  if (marker.toString('latin1') !== 'fLaC') throw new Error('Not a FLAC file (no "fLaC" marker).')
  position += 4

  // Each block has a 4-byte header: a "last block" bit, a 7-bit type and a 24-bit length.
  const blocks: Block[] = []
  for (;;) {
    const header = await readExact(file, position, 4)
    const isLast = (header[0] & 0x80) !== 0
    const type = header[0] & 0x7f
    const length = header.readUIntBE(1, 3)
    if (type === INVALID) throw new Error('The file has an invalid FLAC metadata block.')
    blocks.push({ type, data: await readExact(file, position + 4, length) })
    position += 4 + length
    if (isLast) break
  }
  if (blocks[0]?.type !== STREAMINFO)
    throw new Error('The file is missing its FLAC STREAMINFO block.')
  return { prefix, blocks, audioOffset: position }
}

/**
 * Decodes a VORBIS_COMMENT block (little-endian lengths, UTF-8 text).
 *
 * @param data - The block's contents, without its 4-byte header.
 * @returns The vendor string and the "KEY=value" comments in file order.
 * @throws If a length points past the end of the block (corrupt tags).
 */
export function parseVorbisComment(data: Buffer): VorbisComment {
  let offset = 0
  /**
   * Claims the next bytes of the block.
   *
   * @param byteCount - Number of bytes.
   * @returns The offset where those bytes start (`offset` is then just after them).
   * @throws If fewer than `byteCount` bytes are left.
   */
  const take = (byteCount: number): number => {
    if (offset + byteCount > data.length) throw new Error('The file’s existing tags are corrupt.')
    const start = offset
    offset += byteCount
    return start
  }
  const vendorLength = data.readUInt32LE(take(4))
  const vendor = data.toString('utf8', take(vendorLength), offset)
  const commentCount = data.readUInt32LE(take(4))
  const comments: string[] = []
  for (let commentIndex = 0; commentIndex < commentCount; commentIndex++) {
    const length = data.readUInt32LE(take(4))
    comments.push(data.toString('utf8', take(length), offset))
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
  const file = await open(path, 'r')
  try {
    const { blocks } = await readMetadata(file)
    const commentBlock = blocks.find((block) => block.type === VORBIS_COMMENT)
    return commentBlock ? parseVorbisComment(commentBlock.data) : null
  } finally {
    await file.close()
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
   * @param text - The string to append.
   */
  const pushString = (text: string): void => {
    const bytes = Buffer.from(text, 'utf8')
    const length = Buffer.alloc(4)
    length.writeUInt32LE(bytes.length)
    parts.push(length, bytes)
  }
  pushString(vendor)
  const commentCount = Buffer.alloc(4)
  commentCount.writeUInt32LE(comments.length)
  parts.push(commentCount)
  for (const comment of comments) pushString(comment)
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
  const keysWritten = new Set(Object.keys(tags).map((key) => key.toUpperCase()))
  /**
   * Gets a comment's key for comparison.
   *
   * @param comment - A "KEY=value" comment (malformed entries without "=" count as all key).
   * @returns The upper-cased key.
   */
  const keyOf = (comment: string): string => {
    const equalsAt = comment.indexOf('=')
    return (equalsAt < 0 ? comment : comment.slice(0, equalsAt)).toUpperCase()
  }
  const kept = comments.filter((comment) => !keysWritten.has(keyOf(comment)))
  const added = Object.entries(tags)
    .filter(([, value]) => value !== '')
    .map(([key, value]) => `${key.toUpperCase()}=${value}`)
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
  blocks.forEach((block, index) => {
    if (block.data.length > MAX_BLOCK_LENGTH) {
      throw new Error('A metadata block is too large for FLAC.')
    }
    const isLast = index === blocks.length - 1
    const header = Buffer.alloc(4)
    header[0] = (isLast ? 0x80 : 0) | block.type
    header.writeUIntBE(block.data.length, 1, 3)
    parts.push(header, block.data)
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
  const file = await open(path, 'r')
  let metadata: FlacMetadata
  try {
    metadata = await readMetadata(file)
  } finally {
    await file.close()
  }

  const existing = metadata.blocks.find((block) => block.type === VORBIS_COMMENT)
  const current = existing
    ? parseVorbisComment(existing.data)
    : { vendor: 'setscribe', comments: [] }
  const vorbis: Block = {
    type: VORBIS_COMMENT,
    data: buildVorbisComment({
      vendor: current.vendor,
      comments: mergeTags(current.comments, tags)
    })
  }

  // Keep block order; put the new comment where the old one was (or right
  // after STREAMINFO), drop old padding (and any extra comment blocks) and
  // add fresh padding at the end.
  const blocks: Block[] = []
  for (const block of metadata.blocks) {
    if (block.type === PADDING) continue
    if (block.type === VORBIS_COMMENT) {
      if (!blocks.includes(vorbis)) blocks.push(vorbis)
      continue
    }
    blocks.push(block)
  }
  if (!blocks.includes(vorbis)) blocks.splice(1, 0, vorbis)

  // Reuse the space the old metadata took when the new tags fit, so the file
  // size barely changes; otherwise leave room for future edits. Sizes count
  // each block's 4-byte header but not the "fLaC" marker.
  const oldMetadataSize = metadata.audioOffset - metadata.prefix.length - 4
  const newMetadataSize = blocks.reduce((total, block) => total + 4 + block.data.length, 0)
  const paddingHeaderSize = 4
  const spare = oldMetadataSize - newMetadataSize - paddingHeaderSize
  const paddingLength = spare >= 0 && spare <= MAX_BLOCK_LENGTH ? spare : DEFAULT_PADDING
  blocks.push({ type: PADDING, data: Buffer.alloc(paddingLength) })

  const header = serializeHeader(metadata.prefix, blocks)
  const audioLength = original.size - metadata.audioOffset

  await replaceViaTemp(path, async (tempPath) => {
    const output = createWriteStream(tempPath, { flags: 'wx' })
    output.write(header)
    await pipeline(createReadStream(path, { start: metadata.audioOffset }), output)
    const written = await stat(tempPath)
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
