import { readdir, readFile, writeFile } from 'node:fs/promises'
import { TagTypes } from 'node-taglib-sharp'
import { describe, expect, it, vi } from 'vitest'
import { makeMp3 } from '../test-utils/mp3-fixture'
import { useTempDir } from '../test-utils/temp-dir'
import { taglibHandler, type TaglibFormat } from './taglib'

const dir = useTempDir()

/** A plain ID3 format with no special handling, so the shared code is what's tested. */
function plainFormat(overrides: Partial<TaglibFormat> = {}): TaglibFormat {
  return {
    mime: 'taglib/mp3',
    codec: () => 'TEST',
    readFields: () => ({}),
    beginWrite: (file) => {
      file.getTag(TagTypes.Id3v2, true)
    },
    writeField: () => {},
    ...overrides
  }
}

describe('taglibHandler: reading', () => {
  it('reads the generic fields and the format’s codec', async () => {
    const handler = taglibHandler(plainFormat())
    const path = await dir.put('a.mp3', makeMp3().file)
    await handler.writeTags(path, {
      TITLE: 'Loser',
      ALBUM: 'Album',
      ARTIST: 'Grateful Dead',
      ALBUMARTIST: 'Grateful Dead',
      TRACKNUMBER: '2',
      TRACKTOTAL: '12',
      DISCNUMBER: '1',
      DISCTOTAL: '2'
    })
    expect(await handler.readTags(path)).toEqual({
      codec: 'TEST',
      tags: {
        TITLE: ['Loser'],
        ALBUM: ['Album'],
        ARTIST: ['Grateful Dead'],
        ALBUMARTIST: ['Grateful Dead'],
        TRACKNUMBER: ['2'],
        TRACKTOTAL: ['12'],
        DISCNUMBER: ['1'],
        DISCTOTAL: ['2']
      }
    })
  })

  it('lets the format override fields, clear them, or leave DATE to the generic year', async () => {
    const handler = taglibHandler(plainFormat())
    const path = await dir.put('a.mp3', makeMp3().file)
    await handler.writeTags(path, { TITLE: 'Loser', ARTIST: 'X' })
    const overriding = taglibHandler(
      plainFormat({
        readFields: () => ({ TITLE: 'From format', ARTIST: undefined, DATE: undefined })
      })
    )
    expect((await overriding.readTags(path)).tags).toEqual({ TITLE: ['From format'] })
  })
})

describe('taglibHandler: writing', () => {
  it('calls the format’s hooks in order, for every field', async () => {
    const calls: string[] = []
    const handler = taglibHandler(
      plainFormat({
        prepareCopy: async (tmp) => {
          calls.push(`prepare ${tmp.endsWith('.tmp')}`)
        },
        beginWrite: (file) => {
          calls.push('begin')
          file.getTag(TagTypes.Id3v2, true)
        },
        writeField: (_file, key, value) => {
          calls.push(`${key}=${value}`)
        },
        finishWrite: () => {
          calls.push('finish')
        }
      })
    )
    await handler.writeTags(await dir.put('a.mp3', makeMp3().file), { TITLE: 'a', ALBUM: 'b' })
    expect(calls).toEqual(['prepare true', 'begin', 'TITLE=a', 'ALBUM=b', 'finish'])
  })

  it('accepts a value the format says may read back differently', async () => {
    const readBackAs = vi.fn((key: string, value: string) =>
      key === 'TITLE' ? [value, 'shortened'] : [value]
    )
    const handler = taglibHandler(
      plainFormat({
        readFields: () => ({ TITLE: 'shortened' }),
        readBackAs
      })
    )
    await handler.writeTags(await dir.put('a.mp3', makeMp3().file), { TITLE: 'long title' })
    expect(readBackAs).toHaveBeenCalledWith('TITLE', 'long title')
  })

  it.each([
    [
      'a field it doesn’t manage',
      { COMPOSER: 'Garcia' },
      '"COMPOSER" isn’t a field this app writes.'
    ],
    [
      'a track number that isn’t a whole number',
      { TRACKNUMBER: '3a' },
      'Track must be a whole number, got "3a".'
    ],
    ['a negative disc number', { DISCNUMBER: '-1' }, 'Disc must be a whole number, got "-1".'],
    ['a fractional track total', { TRACKTOTAL: '1.5' }, 'Track total must be a whole number'],
    [
      'a value that doesn’t survive the write (track 0)',
      { TRACKNUMBER: '0' },
      /didn’t save correctly \(wrote "0", read ""\)/
    ]
  ])('rejects %s, leaving the file untouched', async (_label, tags, message) => {
    const handler = taglibHandler(plainFormat())
    const { file } = makeMp3()
    const path = await dir.put('a.mp3', file)
    await expect(handler.writeTags(path, tags)).rejects.toThrow(message)
    expect((await readFile(path)).equals(file)).toBe(true)
    expect(await readdir(dir.path)).toEqual(['a.mp3'])
  })

  it('catches a field the format silently didn’t store, leaving the file untouched', async () => {
    // The plain format has no DATE handling, so DATE never reaches the file.
    const handler = taglibHandler(plainFormat())
    const { file } = makeMp3()
    const path = await dir.put('a.mp3', file)
    await expect(handler.writeTags(path, { DATE: '1977' })).rejects.toThrow(
      'DATE didn’t save correctly (wrote "1977", read "").'
    )
    expect((await readFile(path)).equals(file)).toBe(true)
  })

  it('leaves the file untouched when preparing the copy fails', async () => {
    const handler = taglibHandler(
      plainFormat({
        prepareCopy: async (tmp) => {
          await writeFile(tmp, 'mangled')
          throw new Error('damaged')
        }
      })
    )
    const { file } = makeMp3()
    const path = await dir.put('a.mp3', file)
    await expect(handler.writeTags(path, { TITLE: 'x' })).rejects.toThrow('damaged')
    expect((await readFile(path)).equals(file)).toBe(true)
    expect(await readdir(dir.path)).toEqual(['a.mp3'])
  })
})
