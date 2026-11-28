import { mkdtemp, readdir, readFile, rename, rm, stat, writeFile, chmod } from 'node:fs/promises'
import type { Stats } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildVorbisComment,
  flac,
  mergeTags,
  parseVorbisComment,
  readFlacTags,
  writeFlacTags
} from './flac'
import {
  PADDING,
  PICTURE,
  STREAMINFO,
  VORBIS_COMMENT,
  block,
  listBlocks,
  makeFlac,
  streamInfo
} from '../test-utils/flac-fixture'

// Wrap rename and stat so tests can make the final steps fail.
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return { ...actual, rename: vi.fn(actual.rename), stat: vi.fn(actual.stat) }
})

let dir: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'flac-test-'))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

async function put(name: string, data: Buffer): Promise<string> {
  const path = join(dir, name)
  await writeFile(path, data)
  return path
}

const TAGS = {
  TITLE: 'Scarlet Begonias – “live”',
  ALBUM: '1977-05-08 Barton Hall - Ithaca, NY',
  TRACKNUMBER: '4'
}

describe('buildVorbisComment / parseVorbisComment', () => {
  it('round-trips vendor and comments, including UTF-8', () => {
    const vc = { vendor: 'libFLAC', comments: ['TITLE=Café “Live”', 'ARTIST=Grateful Dead', 'X='] }
    expect(parseVorbisComment(buildVorbisComment(vc))).toEqual(vc)
  })

  it('round-trips an empty comment list', () => {
    const vc = { vendor: '', comments: [] }
    expect(parseVorbisComment(buildVorbisComment(vc))).toEqual(vc)
  })

  it('writes little-endian lengths as the FLAC spec requires', () => {
    const data = buildVorbisComment({ vendor: 'ab', comments: ['K=v'] })
    expect([...data]).toEqual([2, 0, 0, 0, 0x61, 0x62, 1, 0, 0, 0, 3, 0, 0, 0, 0x4b, 0x3d, 0x76])
  })

  it('rejects a block cut off in the middle of a comment', () => {
    const data = buildVorbisComment({ vendor: 'v', comments: ['TITLE=Long title'] })
    expect(() => parseVorbisComment(data.subarray(0, data.length - 3))).toThrow(/corrupt/)
  })

  it('rejects a comment count larger than the block holds', () => {
    const data = buildVorbisComment({ vendor: 'v', comments: [] })
    data.writeUInt32LE(5, data.length - 4)
    expect(() => parseVorbisComment(data)).toThrow(/corrupt/)
  })

  it('rejects an empty block', () => {
    expect(() => parseVorbisComment(Buffer.alloc(0))).toThrow(/corrupt/)
  })
})

describe('mergeTags', () => {
  it('replaces existing entries case-insensitively and keeps the rest', () => {
    const merged = mergeTags(['title=Old', 'TITLE=Older', 'COMMENT=keep', 'Artist=Old'], {
      TITLE: 'New',
      artist: 'GD'
    })
    expect(merged).toEqual(['COMMENT=keep', 'TITLE=New', 'ARTIST=GD'])
  })

  it('keeps malformed entries that have no "="', () => {
    expect(mergeTags(['TITLEX', 'NOTE'], { TITL: 'a', NOT: 'b' })).toEqual([
      'TITLEX',
      'NOTE',
      'TITL=a',
      'NOT=b'
    ])
  })

  it('does not treat a key prefix as a match', () => {
    expect(mergeTags(['TITLESORT=x'], { TITLE: 'y' })).toEqual(['TITLESORT=x', 'TITLE=y'])
  })

  it('removes a tag when its new value is empty', () => {
    expect(mergeTags(['ALBUMARTIST=Old', 'TITLE=x'], { albumartist: '' })).toEqual(['TITLE=x'])
  })

  it('keeps "=" characters inside values', () => {
    expect(mergeTags([], { COMMENT: 'a=b' })).toEqual(['COMMENT=a=b'])
  })
})

describe('readFlacTags', () => {
  it('reads the Vorbis comment block', async () => {
    const path = await put('a.flac', makeFlac({ comments: ['TITLE=Loser'], vendor: 'v1' }).file)
    expect(await readFlacTags(path)).toEqual({ vendor: 'v1', comments: ['TITLE=Loser'] })
  })

  it('returns null when the file has no tags', async () => {
    const path = await put('a.flac', makeFlac().file)
    expect(await readFlacTags(path)).toBeNull()
  })

  it('reads past an ID3v2 header', async () => {
    const path = await put('a.flac', makeFlac({ id3: true, comments: ['TITLE=x'] }).file)
    expect((await readFlacTags(path))?.comments).toEqual(['TITLE=x'])
  })

  it('rejects a file that is not FLAC', async () => {
    const path = await put('a.flac', Buffer.from('RIFF....WAVEfmt '))
    await expect(readFlacTags(path)).rejects.toThrow(/Not a FLAC file/)
  })
})

describe('writeFlacTags', () => {
  it('writes the tags, keeps other comments and leaves the audio byte-for-byte intact', async () => {
    const { file, audio } = makeFlac({ comments: ['TITLE=Old', 'COMMENT=keep'], padding: 1024 })
    const path = await put('a.flac', file)
    await writeFlacTags(path, TAGS)

    const after = await readFile(path)
    expect(after.subarray(after.length - audio.length).equals(audio)).toBe(true)
    expect(await readFlacTags(path)).toEqual({
      vendor: 'reference libFLAC 1.4.3',
      comments: [
        'COMMENT=keep',
        `TITLE=${TAGS.TITLE}`,
        `ALBUM=${TAGS.ALBUM}`,
        `TRACKNUMBER=${TAGS.TRACKNUMBER}`
      ]
    })
  })

  it('removes tags written with an empty value', async () => {
    const path = await put('a.flac', makeFlac({ comments: ['TITLE=Old', 'DATE=1977'] }).file)
    await writeFlacTags(path, { DATE: '', TITLE: 'New' })
    expect((await readFlacTags(path))?.comments).toEqual(['TITLE=New'])
  })

  it('reuses existing padding so the file size does not change', async () => {
    const { file } = makeFlac({ comments: ['TITLE=Old'], padding: 1024 })
    const path = await put('a.flac', file)
    await writeFlacTags(path, TAGS)
    expect((await readFile(path)).length).toBe(file.length)
  })

  it('adds 4 KiB of fresh padding when the new tags do not fit the old space', async () => {
    const path = await put('a.flac', makeFlac().file)
    await writeFlacTags(path, TAGS)
    const blocks = listBlocks(await readFile(path))
    expect(blocks.at(-1)).toMatchObject({ type: PADDING, length: 4096, last: true })
  })

  it('keeps STREAMINFO first, other blocks in order, and only marks the final block as last', async () => {
    const path = await put(
      'a.flac',
      makeFlac({ comments: ['A=1'], picture: true, padding: 64 }).file
    )
    await writeFlacTags(path, TAGS)
    const blocks = listBlocks(await readFile(path))
    expect(blocks.map((b) => b.type)).toEqual([STREAMINFO, VORBIS_COMMENT, PICTURE, PADDING])
    expect(blocks.map((b) => b.last)).toEqual([false, false, false, true])
  })

  it('inserts a comment block right after STREAMINFO when the file has none', async () => {
    const path = await put('a.flac', makeFlac({ picture: true }).file)
    await writeFlacTags(path, TAGS)
    const blocks = listBlocks(await readFile(path))
    expect(blocks.map((b) => b.type)).toEqual([STREAMINFO, VORBIS_COMMENT, PICTURE, PADDING])
    expect((await readFlacTags(path))?.vendor).toBe('setlistapp')
  })

  it('collapses duplicate comment blocks into one', async () => {
    const vc = (c: string): Buffer =>
      block(VORBIS_COMMENT, buildVorbisComment({ vendor: 'v', comments: [c] }))
    const file = Buffer.concat([
      Buffer.from('fLaC'),
      block(STREAMINFO, streamInfo()),
      vc('A=1'),
      block(VORBIS_COMMENT, buildVorbisComment({ vendor: 'v', comments: ['B=2'] }), true),
      Buffer.from('audio')
    ])
    const path = await put('a.flac', file)
    await writeFlacTags(path, { TITLE: 't' })
    const types = listBlocks(await readFile(path)).map((b) => b.type)
    expect(types.filter((t) => t === VORBIS_COMMENT)).toHaveLength(1)
    expect((await readFlacTags(path))?.comments).toEqual(['A=1', 'TITLE=t'])
  })

  it('keeps an ID3v2 header in front of the stream', async () => {
    const { file, audio } = makeFlac({ id3: true })
    const path = await put('a.flac', file)
    await writeFlacTags(path, TAGS)
    const after = await readFile(path)
    expect(after.subarray(0, 30).equals(file.subarray(0, 30))).toBe(true)
    expect(after.subarray(30, 34).toString('latin1')).toBe('fLaC')
    expect(after.subarray(after.length - audio.length).equals(audio)).toBe(true)
    expect(listBlocks(after, 30)[1].type).toBe(VORBIS_COMMENT)
  })

  it('is idempotent: writing the same tags twice does not duplicate them', async () => {
    const path = await put('a.flac', makeFlac({ comments: ['COMMENT=keep'] }).file)
    await writeFlacTags(path, TAGS)
    const once = await readFile(path)
    await writeFlacTags(path, TAGS)
    expect((await readFile(path)).equals(once)).toBe(true)
  })

  it('keeps the file permissions', async () => {
    const path = await put('a.flac', makeFlac().file)
    await chmod(path, 0o640)
    await writeFlacTags(path, TAGS)
    expect((await stat(path)).mode & 0o777).toBe(0o640)
  })

  it.each([
    ['a file that is not FLAC', Buffer.from('this is not a flac file at all'), /Not a FLAC file/],
    [
      'a truncated file',
      makeFlac({ comments: ['TITLE=x'] }).file.subarray(0, 50),
      /ends unexpectedly/
    ],
    [
      'a file whose first block is not STREAMINFO',
      Buffer.concat([Buffer.from('fLaC'), block(PADDING, Buffer.alloc(8), true)]),
      /STREAMINFO/
    ],
    [
      'a file with an invalid block type',
      Buffer.concat([
        Buffer.from('fLaC'),
        block(STREAMINFO, streamInfo()),
        block(127, Buffer.alloc(2), true)
      ]),
      /invalid FLAC metadata block/
    ],
    [
      'a file with corrupt existing tags',
      Buffer.concat([
        Buffer.from('fLaC'),
        block(STREAMINFO, streamInfo()),
        block(VORBIS_COMMENT, Buffer.from([9, 0, 0, 0, 1]), true)
      ]),
      /corrupt/
    ]
  ])('leaves %s untouched and reports why', async (_label, data, message) => {
    const path = await put('bad.flac', data)
    await expect(writeFlacTags(path, TAGS)).rejects.toThrow(message)
    expect((await readFile(path)).equals(data)).toBe(true)
    expect(await readdir(dir)).toEqual(['bad.flac'])
  })

  it('refuses to replace the original when the rewritten copy is the wrong size', async () => {
    const { file } = makeFlac({ comments: ['TITLE=Old'] })
    const path = await put('a.flac', file)
    const realStat = vi.mocked(stat).getMockImplementation()!
    // Report the rewritten temp copy as one byte short.
    vi.mocked(stat).mockImplementation(async (p, ...rest) => {
      const s = (await realStat(p, ...rest)) as Stats
      return String(p).endsWith('.tmp') ? ({ ...s, size: s.size - 1 } as Stats) : s
    })
    try {
      await expect(writeFlacTags(path, TAGS)).rejects.toThrow(/wrong size/)
    } finally {
      vi.mocked(stat).mockImplementation(realStat)
    }
    expect((await readFile(path)).equals(file)).toBe(true)
    expect(await readdir(dir)).toEqual(['a.flac'])
  })

  it('removes its temp file and keeps the original when the final rename fails', async () => {
    const { file } = makeFlac({ comments: ['TITLE=Old'] })
    const path = await put('a.flac', file)
    vi.mocked(rename).mockRejectedValueOnce(new Error('EBUSY: file is open in another program'))
    await expect(writeFlacTags(path, TAGS)).rejects.toThrow(/EBUSY/)
    expect((await readFile(path)).equals(file)).toBe(true)
    expect(await readdir(dir)).toEqual(['a.flac'])
  })
})

describe('flac handler', () => {
  it('reads tags grouped by key, with the codec', async () => {
    const path = await put('a.flac', makeFlac({ comments: ['TITLE=Loser', 'artist=X'] }).file)
    expect(await flac.readTags(path)).toEqual({
      tags: { TITLE: ['Loser'], ARTIST: ['X'] },
      codec: 'FLAC'
    })
  })

  it('writes with the FLAC writer', async () => {
    const path = await put('a.flac', makeFlac({ comments: ['COMMENT=keep'] }).file)
    await flac.writeTags(path, { TITLE: 'x' })
    expect((await flac.readTags(path)).tags).toEqual({ COMMENT: ['keep'], TITLE: ['x'] })
  })
})
