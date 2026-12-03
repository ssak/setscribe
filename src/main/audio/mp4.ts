// M4A/MP4 (AAC or ALAC audio): iTunes-style MP4 metadata, written with
// node-taglib-sharp, plus one container fix the library needs.
//
// node-taglib-sharp can't add tags to an MP4 that has no "udta" (user data)
// box yet: it crashes. Most encoders write one, but not all. This module
// inserts the same empty skeleton iTunes and ffmpeg write
// (udta > meta > hdlr "mdir/appl" + empty ilst) so the library can fill it.
//
// Inserting bytes inside "moov" moves everything after it. If the audio
// ("mdat") comes after "moov", every chunk offset in the stco/co64 tables
// must move by the same amount or players will read garbage.

import { readFile, writeFile } from 'node:fs/promises'
import { Mpeg4BoxType, TagTypes, type Mpeg4AppleTag } from 'node-taglib-sharp'
import { u32 } from './bytes'
import { taglibHandler } from './taglib'

/** Where one box is in the file. */
interface BoxRef {
  /** Four characters, e.g. "moov". */
  type: string
  /** Offset of the box's first byte. */
  start: number
  /** Total size, header included. */
  size: number
  /** 8, or 16 with a 64-bit size. */
  headerSize: number
}

/** Boxes whose children we walk to find the chunk offset tables. */
const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl'])

/**
 * Lists the boxes laid out one after another in a region of an MP4 file,
 * handling 64-bit sizes and size 0 ("runs to the end of its parent").
 *
 * @param file - The whole file.
 * @param start - Offset where the first box starts.
 * @param end - Offset where the region ends.
 * @returns Each box's type, offset, total size and header size, in order.
 * @throws If a box's size is smaller than its header or runs past `end`.
 */
function readBoxes(file: Buffer, start: number, end: number): BoxRef[] {
  const boxes: BoxRef[] = []
  let position = start
  while (position + 8 <= end) {
    let size = file.readUInt32BE(position)
    const type = file.toString('latin1', position + 4, position + 8)
    let headerSize = 8
    if (size === 1) {
      // A 64-bit size follows the type.
      if (position + 16 > end) throw new Error('The MP4 file structure is damaged.')
      size = Number(file.readBigUInt64BE(position + 8))
      headerSize = 16
    } else if (size === 0) {
      size = end - position // box runs to the end of its parent
    }
    if (size < headerSize || position + size > end) {
      throw new Error('The MP4 file structure is damaged.')
    }
    boxes.push({ type, start: position, size, headerSize })
    position += size
  }
  return boxes
}

/**
 * Finds every chunk offset table (stco or co64) under a box, through
 * moov > trak > mdia > minf > stbl.
 *
 * @param file - The whole file.
 * @param parent - The box to search, normally moov.
 * @returns The offset tables found, in file order.
 */
function findOffsetTables(file: Buffer, parent: BoxRef): BoxRef[] {
  const found: BoxRef[] = []
  const children = readBoxes(file, parent.start + parent.headerSize, parent.start + parent.size)
  for (const child of children) {
    if (child.type === 'stco' || child.type === 'co64') found.push(child)
    else if (CONTAINERS.has(child.type)) found.push(...findOffsetTables(file, child))
  }
  return found
}

/**
 * Builds an MP4 box: 32-bit size, 4-character type, then the payload.
 *
 * @param type - Box type, e.g. "udta".
 * @param payload - Contents, concatenated in order.
 * @returns The box's bytes.
 */
function box(type: string, ...payload: Buffer[]): Buffer {
  const body = Buffer.concat(payload)
  return Buffer.concat([u32(8 + body.length), Buffer.from(type, 'latin1'), body])
}

/** udta > meta > (hdlr "mdir"/"appl", empty ilst), as iTunes and ffmpeg write it. */
export const EMPTY_USER_DATA = box(
  'udta',
  box(
    'meta',
    Buffer.alloc(4), // version + flags
    box(
      'hdlr',
      Buffer.alloc(4),
      Buffer.alloc(4),
      Buffer.from('mdirappl', 'latin1'),
      Buffer.alloc(9)
    ),
    box('ilst')
  )
)

/**
 * Adds an empty user-data box (udta > meta > hdlr + ilst) to the end of
 * "moov", which node-taglib-sharp needs before it can tag a file. moov's size
 * is updated, and every chunk offset pointing past the insertion point moves
 * by the same amount so the audio is still found.
 *
 * @param file - The whole MP4/M4A file.
 * @returns A patched copy of the file, or null when it already has user data.
 * @throws If there's no moov box, the box structure or an offset table is damaged, or a 32-bit offset would overflow.
 */
export function addMp4UserData(file: Buffer): Buffer | null {
  const moov = readBoxes(file, 0, file.length).find((box) => box.type === 'moov')
  if (!moov) throw new Error('No movie header ("moov") found. Is this a complete MP4/M4A file?')
  const children = readBoxes(file, moov.start + moov.headerSize, moov.start + moov.size)
  if (children.some((child) => child.type === 'udta')) return null

  const insertAt = moov.start + moov.size
  const addedBytes = EMPTY_USER_DATA.length
  const tables = findOffsetTables(file, moov) // all inside moov, so before insertAt
  const patched = Buffer.concat([
    file.subarray(0, insertAt),
    EMPTY_USER_DATA,
    file.subarray(insertAt)
  ])

  if (moov.headerSize === 16) {
    patched.writeBigUInt64BE(BigInt(moov.size + addedBytes), moov.start + 8)
  } else {
    if (moov.size + addedBytes > 0xffffffff) throw new Error('The MP4 movie header is too large.')
    patched.writeUInt32BE(moov.size + addedBytes, moov.start)
  }

  // Each table: version + flags (4 bytes), an entry count (4 bytes), then the
  // offsets (4 bytes each in stco, 8 in co64).
  for (const table of tables) {
    const countAt = table.start + table.headerSize + 4
    const entryCount = patched.readUInt32BE(countAt)
    const entrySize = table.type === 'stco' ? 4 : 8
    const firstEntryAt = countAt + 4
    if (firstEntryAt + entryCount * entrySize > table.start + table.size) {
      throw new Error('The MP4 chunk offset table is damaged.')
    }
    for (let entry = 0; entry < entryCount; entry++) {
      const entryAt = firstEntryAt + entry * entrySize
      if (entrySize === 4) {
        const offset = patched.readUInt32BE(entryAt)
        if (offset < insertAt) continue
        if (offset + addedBytes > 0xffffffff) {
          throw new Error(
            'The file is too large to add tags to without rewriting its offset table.'
          )
        }
        patched.writeUInt32BE(offset + addedBytes, entryAt)
      } else {
        const offset = patched.readBigUInt64BE(entryAt)
        if (offset >= BigInt(insertAt))
          patched.writeBigUInt64BE(offset + BigInt(addedBytes), entryAt)
      }
    }
  }
  return patched
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

/** M4A/MP4 files (AAC or ALAC): iTunes-style metadata. The full date goes in ©day. */
export const mp4 = taglibHandler({
  mime: 'taglib/m4a',
  /**
   * Names the codec from the audio track's sample entry.
   *
   * @param file - An open M4A file.
   * @returns "ALAC (M4A)" or "AAC (M4A)".
   */
  codec(file) {
    const descriptions = (file.properties?.codecs ?? [])
      .map((codec) => codec?.description ?? '')
      .join(' ')
    return /alac/i.test(descriptions) ? 'ALAC (M4A)' : 'AAC (M4A)'
  },
  /**
   * Reads the full date from the ©day atom (the generic tag only gives a year).
   *
   * @param file - An open M4A file.
   * @returns `{ DATE }` when ©day is set, otherwise nothing (the generic year is used).
   */
  readFields(file) {
    const apple = file.getTag(TagTypes.Apple, false) as Mpeg4AppleTag | undefined
    const day = apple?.getFirstQuickTimeString(Mpeg4BoxType.DAY)
    return day ? { DATE: day } : {}
  },
  /**
   * Makes sure the file has an iTunes-style tag to write into.
   *
   * @param file - The temp copy being written.
   */
  beginWrite(file) {
    file.getTag(TagTypes.Apple, true)
  },
  /**
   * Writes the date into ©day (other fields are handled by the generic tag).
   *
   * @param file - The temp copy being written.
   * @param key - Field key; only DATE is handled here.
   * @param value - The date; empty removes it.
   */
  writeField(file, key, value) {
    if (key !== 'DATE') return
    const apple = file.getTag(TagTypes.Apple, true) as Mpeg4AppleTag
    apple.setQuickTimeString(Mpeg4BoxType.DAY, value || undefined!)
  },
  /**
   * Adds user data to the temp copy if it has none (see {@link addMp4UserData}).
   *
   * @param tempPath - Path of the temp copy.
   * @returns Resolves once the copy is ready for the library.
   * @throws If the MP4 structure is damaged.
   */
  async prepareCopy(tempPath) {
    const patched = addMp4UserData(await readFile(tempPath))
    if (patched) await writeFile(tempPath, patched)
  }
})
