// Small, structurally valid MP4/M4A files (AAC or ALAC) for tests. The audio
// payload is random bytes: tag writers never decode audio, they only have to
// keep it intact and keep the chunk offsets pointing at it.

import { randomBytes } from 'node:crypto'
import { u16, u32, u8 } from '../audio/bytes'

// ---------------------------------------------------------------------------
// MP4 / M4A with one audio track (AAC "mp4a" or Apple Lossless "alac").
// ---------------------------------------------------------------------------

/**
 * Builds an MP4 box: 32-bit size, 4-character type, then the payload.
 *
 * @param type - Box type, e.g. "moov" ("\u00a9nam" for ©nam).
 * @param payload - Contents, concatenated in order.
 * @returns The box's bytes.
 */
export function box(type: string, ...payload: Buffer[]): Buffer {
  const body = Buffer.concat(payload)
  return Buffer.concat([u32(8 + body.length), Buffer.from(type, 'latin1'), body])
}
/**
 * Builds an MP4 "full box": a box whose contents start with a version byte and 24-bit flags.
 *
 * @param type - Box type.
 * @param version - Version byte.
 * @param flags - 24-bit flags.
 * @param payload - The rest of the contents.
 * @returns The box's bytes.
 */
const fullBox = (type: string, version: number, flags: number, ...payload: Buffer[]): Buffer =>
  box(
    type,
    u8(version),
    Buffer.from([(flags >> 16) & 0xff, (flags >> 8) & 0xff, flags & 0xff]),
    ...payload
  )

/**
 * Builds the audio sample description for the track: AAC ("mp4a" with an
 * ES descriptor) or Apple Lossless ("alac" with its decoder settings).
 *
 * @param codec - Which codec.
 * @returns The sample entry box.
 */
function sampleEntry(codec: 'mp4a' | 'alac'): Buffer {
  const audioEntry = [
    Buffer.alloc(6), // reserved
    u16(1), // data reference index
    Buffer.alloc(8), // reserved
    u16(2), // channels
    u16(16), // sample size
    u16(0), // pre-defined
    u16(0), // reserved
    u32(44100 * 65536) // sample rate 16.16
  ]
  if (codec === 'alac') {
    const cookie = Buffer.concat([
      u32(4096), // frames per packet
      u8(0), // compatible version
      u8(16), // bit depth
      u8(40),
      u8(10),
      u8(14), // pb, mb, kb
      u8(2), // channels
      u16(255), // max run
      u32(0), // max frame bytes
      u32(0), // average bit rate
      u32(44100) // sample rate
    ])
    return box('alac', ...audioEntry, fullBox('alac', 0, 0, cookie))
  }
  // Minimal ES descriptor for AAC-LC 44.1 kHz stereo.
  const decSpecific = Buffer.from([0x05, 0x02, 0x12, 0x10])
  const decConfig = Buffer.concat([
    Buffer.from([0x04, 13 + decSpecific.length, 0x40, 0x15]),
    Buffer.from([0, 0, 0]),
    u32(128000),
    u32(128000),
    decSpecific
  ])
  const slConfig = Buffer.from([0x06, 0x01, 0x02])
  const es = Buffer.concat([
    Buffer.from([0x03, 3 + decConfig.length + slConfig.length]),
    u16(1),
    u8(0),
    decConfig,
    slConfig
  ])
  return box('mp4a', ...audioEntry, fullBox('esds', 0, 0, es))
}

export interface Mp4Options {
  codec?: 'mp4a' | 'alac'
  /** Put the movie header after the audio (common for files written by encoders). */
  moovLast?: boolean
  samples?: number
  /** Use a 64-bit chunk offset table (co64) instead of stco. */
  co64?: boolean
  /** Write the moov box with a 64-bit ("largesize") header. */
  largeMoov?: boolean
  /** Give mdat a size of 0, meaning "runs to the end of the file". */
  mdatToEnd?: boolean
  /** Add an existing udta > meta > ilst with a title (as encoders usually do). */
  withUserData?: boolean
}

/**
 * Builds a small M4A file with one audio track whose chunk offset table
 * points at random "audio" bytes. A correct tag writer must keep that table
 * right if the audio moves.
 *
 * @param opts - Codec and layout variations (see {@link Mp4Options}).
 * @returns The whole file, and the audio bytes so tests can find them again.
 */
export function makeMp4(opts: Mp4Options = {}): { file: Buffer; audio: Buffer } {
  const codec = opts.codec ?? 'mp4a'
  const samples = opts.samples ?? 10
  const sampleSize = 400
  const audio = randomBytes(samples * sampleSize)
  const ftyp = box('ftyp', Buffer.from('M4A '), u32(0), Buffer.from('M4A isommp42'))

  /**
   * Builds the movie header box (moov) for the track.
   *
   * @param audioOffset - Where the audio starts in the file, stored in the chunk offset table.
   * @returns The moov box (64-bit header if `largeMoov`).
   */
  const buildMoov = (audioOffset: number): Buffer => {
    const mvhd = fullBox(
      'mvhd',
      0,
      0,
      u32(0),
      u32(0),
      u32(44100),
      u32(samples * 1024),
      u32(0x00010000),
      u16(0x0100),
      Buffer.alloc(10),
      Buffer.from([
        0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        0, 0x40, 0, 0, 0
      ]),
      Buffer.alloc(24),
      u32(2)
    )
    const tkhd = fullBox(
      'tkhd',
      0,
      7,
      u32(0),
      u32(0),
      u32(1),
      u32(0),
      u32(samples * 1024),
      Buffer.alloc(8),
      u16(0),
      u16(0),
      u16(0x0100),
      u16(0),
      Buffer.from([
        0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        0, 0x40, 0, 0, 0
      ]),
      u32(0),
      u32(0)
    )
    const mdhd = fullBox(
      'mdhd',
      0,
      0,
      u32(0),
      u32(0),
      u32(44100),
      u32(samples * 1024),
      u16(0x55c4),
      u16(0)
    )
    const hdlr = fullBox(
      'hdlr',
      0,
      0,
      u32(0),
      Buffer.from('soun'),
      Buffer.alloc(12),
      Buffer.from('SoundHandler\0')
    )
    const smhd = fullBox('smhd', 0, 0, u16(0), u16(0))
    const dinf = box('dinf', fullBox('dref', 0, 0, u32(1), fullBox('url ', 0, 1)))
    const stsd = fullBox('stsd', 0, 0, u32(1), sampleEntry(codec))
    const stts = fullBox('stts', 0, 0, u32(1), u32(samples), u32(1024))
    const stsc = fullBox('stsc', 0, 0, u32(1), u32(1), u32(samples), u32(1))
    const stsz = fullBox('stsz', 0, 0, u32(sampleSize), u32(samples))
    const offsetBuf = Buffer.alloc(8)
    offsetBuf.writeBigUInt64BE(BigInt(audioOffset))
    const stco = opts.co64
      ? fullBox('co64', 0, 0, u32(1), offsetBuf)
      : fullBox('stco', 0, 0, u32(1), u32(audioOffset))
    const stbl = box('stbl', stsd, stts, stsc, stsz, stco)
    const minf = box('minf', smhd, dinf, stbl)
    const mdia = box('mdia', mdhd, hdlr, minf)
    const trak = box('trak', tkhd, mdia)
    const children = [mvhd, trak]
    if (opts.withUserData) children.push(userData('Existing title'))
    if (!opts.largeMoov) return box('moov', ...children)
    const body = Buffer.concat(children)
    const size = Buffer.alloc(8)
    size.writeBigUInt64BE(BigInt(16 + body.length))
    return Buffer.concat([u32(1), Buffer.from('moov', 'latin1'), size, body])
  }
  /**
   * Builds the media data box holding the audio.
   *
   * @returns The mdat box (with size 0, "to the end of the file", if `mdatToEnd`).
   */
  const mdatBox = (): Buffer => {
    const b = box('mdat', audio)
    if (opts.mdatToEnd) b.writeUInt32BE(0, 0)
    return b
  }

  if (opts.moovLast) {
    const moov = buildMoov(ftyp.length + 8)
    return { file: Buffer.concat([ftyp, box('mdat', audio), moov]), audio }
  }
  const moovSize = buildMoov(0).length
  const moov = buildMoov(ftyp.length + moovSize + 8)
  return { file: Buffer.concat([ftyp, moov, mdatBox()]), audio }
}

/**
 * Builds udta > meta > hdlr + ilst with one ©nam (title) item, as iTunes writes it.
 *
 * @param title - The title to store.
 * @returns The udta box.
 */
function userData(title: string): Buffer {
  const data = fullBox('data', 0, 1, u32(0), Buffer.from(title, 'utf8'))
  return box(
    'udta',
    fullBox(
      'meta',
      0,
      0,
      fullBox('hdlr', 0, 0, u32(0), Buffer.from('mdirappl'), Buffer.alloc(9)),
      box('ilst', box('\u00a9nam', data))
    )
  )
}

/**
 * Reads where the first chunk of audio is, from the stco (or co64) table.
 *
 * @param file - A whole MP4 file.
 * @returns The byte offset of the first audio chunk.
 */
export function firstChunkOffset(file: Buffer): number {
  const stco = file.indexOf('stco', 0, 'latin1')
  if (stco >= 0) return file.readUInt32BE(stco + 12)
  const co64 = file.indexOf('co64', 0, 'latin1')
  return Number(file.readBigUInt64BE(co64 + 12))
}
