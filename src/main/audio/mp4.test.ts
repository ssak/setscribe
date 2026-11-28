import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { box, firstChunkOffset, makeMp4, type Mp4Options } from '../test-utils/mp4-fixture'
import { useTempDir } from '../test-utils/temp-dir'
import { EMPTY_USER_DATA, addMp4UserData, mp4 } from './mp4'

const EXTRA = EMPTY_USER_DATA.length

/** The audio bytes the first chunk offset points at. */
const audioAt = (file: Buffer, length: number): Buffer =>
  file.subarray(firstChunkOffset(file), firstChunkOffset(file) + length)

function topLevel(file: Buffer): { type: string; size: number }[] {
  const out: { type: string; size: number }[] = []
  let pos = 0
  while (pos < file.length) {
    let size = file.readUInt32BE(pos)
    if (size === 1) size = Number(file.readBigUInt64BE(pos + 8))
    if (size === 0) size = file.length - pos
    out.push({ type: file.toString('latin1', pos + 4, pos + 8), size })
    pos += size
  }
  return out
}

describe('EMPTY_USER_DATA', () => {
  it('is udta > meta > (hdlr mdir/appl, ilst)', () => {
    expect(EMPTY_USER_DATA.toString('latin1', 4, 8)).toBe('udta')
    expect(EMPTY_USER_DATA.readUInt32BE(0)).toBe(EXTRA)
    expect(EMPTY_USER_DATA.includes('mdirappl', 0, 'latin1')).toBe(true)
    expect(EMPTY_USER_DATA.subarray(-4).toString('latin1')).toBe('ilst')
  })
})

describe('addMp4UserData', () => {
  it('returns null when the file already has user data', () => {
    expect(addMp4UserData(makeMp4({ withUserData: true }).file)).toBeNull()
  })

  it('adds user data to moov and moves the chunk offsets when moov comes before the audio', () => {
    const { file, audio } = makeMp4()
    const out = addMp4UserData(file)!
    expect(out.length).toBe(file.length + EXTRA)
    expect(firstChunkOffset(out)).toBe(firstChunkOffset(file) + EXTRA)
    expect(audioAt(out, audio.length).equals(audio)).toBe(true)
    const moov = topLevel(out).find((b) => b.type === 'moov')!
    expect(moov.size).toBe(topLevel(file).find((b) => b.type === 'moov')!.size + EXTRA)
    expect(topLevel(out).map((b) => b.type)).toEqual(['ftyp', 'moov', 'mdat'])
  })

  it('leaves chunk offsets alone when the audio comes before moov', () => {
    const { file, audio } = makeMp4({ moovLast: true })
    const out = addMp4UserData(file)!
    expect(firstChunkOffset(out)).toBe(firstChunkOffset(file))
    expect(audioAt(out, audio.length).equals(audio)).toBe(true)
    expect(out.subarray(-EXTRA).equals(EMPTY_USER_DATA)).toBe(true)
  })

  it('moves 64-bit (co64) chunk offsets', () => {
    const { file, audio } = makeMp4({ co64: true })
    const out = addMp4UserData(file)!
    expect(out.includes('co64', 0, 'latin1')).toBe(true)
    expect(audioAt(out, audio.length).equals(audio)).toBe(true)
  })

  it('updates a 64-bit moov size', () => {
    const { file, audio } = makeMp4({ largeMoov: true })
    const out = addMp4UserData(file)!
    const moovAt = out.indexOf('moov', 0, 'latin1') - 4
    expect(out.readUInt32BE(moovAt)).toBe(1)
    expect(Number(out.readBigUInt64BE(moovAt + 8))).toBe(
      Number(file.readBigUInt64BE(moovAt + 8)) + EXTRA
    )
    expect(audioAt(out, audio.length).equals(audio)).toBe(true)
  })

  it('handles an mdat that runs to the end of the file (size 0)', () => {
    const { file, audio } = makeMp4({ mdatToEnd: true })
    const out = addMp4UserData(file)!
    expect(audioAt(out, audio.length).equals(audio)).toBe(true)
  })

  it('rejects a file with no moov box', () => {
    const noMoov = Buffer.concat([box('ftyp', Buffer.from('M4A ')), box('mdat', Buffer.alloc(16))])
    expect(() => addMp4UserData(noMoov)).toThrow(/No movie header/)
  })

  it('rejects a box whose size runs past the end of the file', () => {
    const { file } = makeMp4()
    const broken = Buffer.from(file)
    broken.writeUInt32BE(file.length * 2, 0)
    expect(() => addMp4UserData(broken)).toThrow(/damaged/)
  })

  it('rejects a box smaller than its own header', () => {
    const { file } = makeMp4()
    const broken = Buffer.from(file)
    broken.writeUInt32BE(4, 0)
    expect(() => addMp4UserData(broken)).toThrow(/damaged/)
  })

  it('rejects a 64-bit box header cut off at the end', () => {
    const broken = Buffer.concat([Buffer.from([0, 0, 0, 1]), Buffer.from('moov'), Buffer.alloc(4)])
    expect(() => addMp4UserData(broken)).toThrow(/damaged/)
  })

  it('rejects a chunk offset table with more entries than it holds', () => {
    const { file } = makeMp4()
    const broken = Buffer.from(file)
    const stco = broken.indexOf('stco', 0, 'latin1')
    broken.writeUInt32BE(1000, stco + 8)
    expect(() => addMp4UserData(broken)).toThrow(/offset table is damaged/)
  })

  it('refuses to push a 32-bit chunk offset past 4 GB', () => {
    const { file } = makeMp4()
    const big = Buffer.from(file)
    big.writeUInt32BE(0xffffffff - 1, big.indexOf('stco', 0, 'latin1') + 12)
    expect(() => addMp4UserData(big)).toThrow(/too large/)
  })
})

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

const dir = useTempDir()

const VARIANTS: [string, Mp4Options, string][] = [
  ['AAC, moov first', {}, 'AAC (M4A)'],
  ['ALAC, moov first', { codec: 'alac' }, 'ALAC (M4A)'],
  ['AAC, moov last', { moovLast: true }, 'AAC (M4A)'],
  ['AAC, existing tags', { withUserData: true }, 'AAC (M4A)'],
  ['AAC, co64 offsets', { co64: true }, 'AAC (M4A)'],
  ['ALAC, 64-bit moov size', { codec: 'alac', largeMoov: true }, 'ALAC (M4A)']
]

describe.each(VARIANTS)('mp4 handler: %s', (_label, opts, codec) => {
  it('reports the codec', async () => {
    const path = await dir.put('a.m4a', makeMp4(opts).file)
    expect((await mp4.readTags(path)).codec).toBe(codec)
  })

  it('writes tags, keeping the audio where the chunk offsets point', async () => {
    const { file, audio } = makeMp4(opts)
    const path = await dir.put('a.m4a', file)
    await mp4.writeTags(path, { TITLE: 'Loser', ARTIST: 'AC/DC', DATE: '1977-05-08' })
    expect((await mp4.readTags(path)).tags).toMatchObject({
      TITLE: ['Loser'],
      ARTIST: ['AC/DC'],
      DATE: ['1977-05-08']
    })
    expect(audioAt(await readFile(path), audio.length).equals(audio)).toBe(true)
  })
})

describe('mp4 handler', () => {
  it('reads tags an encoder already wrote', async () => {
    const path = await dir.put('a.m4a', makeMp4({ withUserData: true }).file)
    expect((await mp4.readTags(path)).tags).toEqual({ TITLE: ['Existing title'] })
  })

  it('reports no tags for an untagged file', async () => {
    const path = await dir.put('a.m4a', makeMp4().file)
    expect((await mp4.readTags(path)).tags).toEqual({})
  })

  it('stores the full date in ©day and can remove it', async () => {
    const path = await dir.put('a.m4a', makeMp4().file)
    await mp4.writeTags(path, { DATE: '1977-05-08' })
    expect((await readFile(path)).includes(Buffer.from('\u00a9day', 'latin1'))).toBe(true)
    await mp4.writeTags(path, { DATE: '' })
    expect((await mp4.readTags(path)).tags.DATE).toBeUndefined()
  })

  it('leaves a file without a movie header untouched', async () => {
    const data = Buffer.concat([box('ftyp', Buffer.from('M4A ')), box('mdat', Buffer.alloc(8))])
    const path = await dir.put('a.m4a', data)
    await expect(mp4.writeTags(path, { TITLE: 'x' })).rejects.toThrow()
    expect((await readFile(path)).equals(data)).toBe(true)
  })
})
