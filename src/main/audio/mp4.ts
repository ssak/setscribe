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
import { taglibHandler } from './taglib'

interface BoxRef {
  type: string
  start: number
  size: number
  headerSize: number
}

/** Boxes whose children we walk to find the chunk offset tables. */
const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl'])

function readBoxes(buf: Buffer, start: number, end: number): BoxRef[] {
  const boxes: BoxRef[] = []
  let pos = start
  while (pos + 8 <= end) {
    let size = buf.readUInt32BE(pos)
    const type = buf.toString('latin1', pos + 4, pos + 8)
    let headerSize = 8
    if (size === 1) {
      if (pos + 16 > end) throw new Error('The MP4 file structure is damaged.')
      size = Number(buf.readBigUInt64BE(pos + 8))
      headerSize = 16
    } else if (size === 0) {
      size = end - pos // box runs to the end of its parent
    }
    if (size < headerSize || pos + size > end) {
      throw new Error('The MP4 file structure is damaged.')
    }
    boxes.push({ type, start: pos, size, headerSize })
    pos += size
  }
  return boxes
}

function findOffsetTables(buf: Buffer, parent: BoxRef): BoxRef[] {
  const found: BoxRef[] = []
  for (const child of readBoxes(
    buf,
    parent.start + parent.headerSize,
    parent.start + parent.size
  )) {
    if (child.type === 'stco' || child.type === 'co64') found.push(child)
    else if (CONTAINERS.has(child.type)) found.push(...findOffsetTables(buf, child))
  }
  return found
}

function u32(n: number): Buffer {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}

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
 * Return a copy of the file with an empty user-data box added to "moov", or
 * null when the file already has one. Chunk offsets that point past the
 * insertion are moved so the audio is still found.
 */
export function addMp4UserData(buf: Buffer): Buffer | null {
  const moov = readBoxes(buf, 0, buf.length).find((b) => b.type === 'moov')
  if (!moov) throw new Error('No movie header ("moov") found. Is this a complete MP4/M4A file?')
  const children = readBoxes(buf, moov.start + moov.headerSize, moov.start + moov.size)
  if (children.some((c) => c.type === 'udta')) return null

  const insertAt = moov.start + moov.size
  const extra = EMPTY_USER_DATA.length
  const tables = findOffsetTables(buf, moov) // all inside moov, so before insertAt
  const out = Buffer.concat([buf.subarray(0, insertAt), EMPTY_USER_DATA, buf.subarray(insertAt)])

  if (moov.headerSize === 16) {
    out.writeBigUInt64BE(BigInt(moov.size + extra), moov.start + 8)
  } else {
    if (moov.size + extra > 0xffffffff) throw new Error('The MP4 movie header is too large.')
    out.writeUInt32BE(moov.size + extra, moov.start)
  }

  for (const table of tables) {
    const entriesAt = table.start + table.headerSize + 4 // skip version + flags
    const count = out.readUInt32BE(entriesAt)
    const width = table.type === 'stco' ? 4 : 8
    if (entriesAt + 4 + count * width > table.start + table.size) {
      throw new Error('The MP4 chunk offset table is damaged.')
    }
    for (let i = 0; i < count; i++) {
      const at = entriesAt + 4 + i * width
      if (width === 4) {
        const offset = out.readUInt32BE(at)
        if (offset < insertAt) continue
        if (offset + extra > 0xffffffff) {
          throw new Error(
            'The file is too large to add tags to without rewriting its offset table.'
          )
        }
        out.writeUInt32BE(offset + extra, at)
      } else {
        const offset = out.readBigUInt64BE(at)
        if (offset >= BigInt(insertAt)) out.writeBigUInt64BE(offset + BigInt(extra), at)
      }
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

/** M4A/MP4 files (AAC or ALAC): iTunes-style metadata. The full date goes in ©day. */
export const mp4 = taglibHandler({
  mime: 'taglib/m4a',
  codec(file) {
    const desc = (file.properties?.codecs ?? []).map((c) => c?.description ?? '').join(' ')
    return /alac/i.test(desc) ? 'ALAC (M4A)' : 'AAC (M4A)'
  },
  readFields(file) {
    const apple = file.getTag(TagTypes.Apple, false) as Mpeg4AppleTag | undefined
    const day = apple?.getFirstQuickTimeString(Mpeg4BoxType.DAY)
    return day ? { DATE: day } : {}
  },
  beginWrite(file) {
    file.getTag(TagTypes.Apple, true)
  },
  writeField(file, key, value) {
    if (key !== 'DATE') return
    const apple = file.getTag(TagTypes.Apple, true) as Mpeg4AppleTag
    apple.setQuickTimeString(Mpeg4BoxType.DAY, value || undefined!)
  },
  async prepareCopy(tmp) {
    const patched = addMp4UserData(await readFile(tmp))
    if (patched) await writeFile(tmp, patched)
  }
})
