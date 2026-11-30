import { readFile } from 'node:fs/promises'
import { File as TagFile, Id3v2FrameIdentifiers, TagTypes, type Id3v2Tag } from 'node-taglib-sharp'
import { describe, expect, it } from 'vitest'
import { makeAdts } from '../test-utils/aac-fixture'
import { id3, id3v1 } from '../test-utils/id3-fixture'
import { makeMp3 } from '../test-utils/mp3-fixture'
import { useTempDir } from '../test-utils/temp-dir'
import { aac, mp3 } from './id3'

const dir = useTempDir()

const FORMATS = [
  { label: 'MP3', name: 'a.mp3', handler: mp3, make: makeMp3, mime: 'taglib/mp3', codec: 'MP3' },
  { label: 'AAC', name: 'a.aac', handler: aac, make: makeAdts, mime: 'taglib/aac', codec: 'AAC' }
]

/** Open a written file with the library and look at its raw ID3v2 frames. */
function frames(path: string, mime: string): { version: number; text: (id: string) => string } {
  const f = TagFile.createFromPath(path, mime)
  const tag = f.getTag(TagTypes.Id3v2, false) as Id3v2Tag
  const out = {
    version: tag.version,
    text: (id: string) =>
      tag.getTextAsString(Id3v2FrameIdentifiers[id as keyof typeof Id3v2FrameIdentifiers])
  }
  const snapshot = Object.fromEntries(['TYER', 'TDAT', 'TDRC'].map((id) => [id, out.text(id)]))
  f.dispose()
  return { version: out.version, text: (id) => snapshot[id] }
}

describe.each(FORMATS)('$label', ({ name, handler, make, mime, codec }) => {
  const withTag = (tag: Buffer): Buffer => Buffer.concat([tag, make().file])

  describe('reading', () => {
    it('reports no tags and the codec for an untagged file', async () => {
      expect(await handler.readTags(await dir.put(name, make().file))).toEqual({ tags: {}, codec })
    })

    it('reads an ID3v2.3 date with TDAT in the standard DDMM order', async () => {
      const path = await dir.put(
        name,
        withTag(
          id3(3, [
            ['TYER', '1977'],
            ['TDAT', '0805']
          ])
        )
      )
      expect((await handler.readTags(path)).tags.DATE).toEqual(['1977-05-08'])
    })

    it('reads a year-only ID3v2.3 date', async () => {
      const path = await dir.put(name, withTag(id3(3, [['TYER', '1977']])))
      expect((await handler.readTags(path)).tags.DATE).toEqual(['1977'])
    })

    it('ignores a malformed TDAT', async () => {
      const path = await dir.put(
        name,
        withTag(
          id3(3, [
            ['TYER', '1977'],
            ['TDAT', '5/8']
          ])
        )
      )
      expect((await handler.readTags(path)).tags.DATE).toEqual(['1977'])
    })

    it('reads an ID3v2.4 date (TDRC)', async () => {
      const path = await dir.put(name, withTag(id3(4, [['TDRC', '1977-05-08']])))
      expect((await handler.readTags(path)).tags.DATE).toEqual(['1977-05-08'])
    })

    it('reads "/" in artist, album artist and composer as part of the name (v2.3)', async () => {
      const path = await dir.put(
        name,
        withTag(
          id3(3, [
            ['TPE1', 'AC/DC'],
            ['TPE2', 'Hunter/Garcia Band'],
            ['TCOM', 'Garcia/Hunter']
          ])
        )
      )
      expect((await handler.readTags(path)).tags).toMatchObject({
        ARTIST: ['AC/DC'],
        ALBUMARTIST: ['Hunter/Garcia Band'],
        COMPOSER: ['Garcia/Hunter']
      })
    })

    it('joins an ID3v2.4 frame’s several values with "; "', async () => {
      // v2.4 separates values with NUL; "/" is part of a name, as in v2.3.
      const path = await dir.put(
        name,
        withTag(
          id3(4, [
            ['TPE1', 'Jerry Garcia\0Bob Weir'],
            ['TCOM', 'Garcia/Hunter']
          ])
        )
      )
      expect((await handler.readTags(path)).tags).toMatchObject({
        ARTIST: ['Jerry Garcia; Bob Weir'],
        COMPOSER: ['Garcia/Hunter']
      })
    })

    it('reads genre, composer and comment as other tags', async () => {
      const path = await dir.put(name, make().file)
      const f = TagFile.createFromPath(path, mime)
      f.getTag(TagTypes.Id3v2, true)
      f.tag.genres = ['Rock']
      f.tag.composers = ['Garcia']
      f.tag.comment = 'SBD'
      f.save()
      f.dispose()
      expect((await handler.readTags(path)).tags).toMatchObject({
        GENRE: ['Rock'],
        COMPOSER: ['Garcia'],
        COMMENT: ['SBD']
      })
    })
  })

  describe('writing dates', () => {
    it('writes ID3v2.3 TYER + TDAT in DDMM order, never TDRC', async () => {
      const path = await dir.put(name, make().file)
      await handler.writeTags(path, { DATE: '1977-05-08' })
      const raw = await readFile(path)
      expect(raw.subarray(0, 4).equals(Buffer.from([0x49, 0x44, 0x33, 3]))).toBe(true)
      expect(raw.includes('TDRC', 0, 'latin1')).toBe(false)
      const f = frames(path, mime)
      expect([f.text('TYER'), f.text('TDAT')]).toEqual(['1977', '0805'])
    })

    it('writes a year-only date without TDAT', async () => {
      const path = await dir.put(name, make().file)
      await handler.writeTags(path, { DATE: '1977' })
      expect((await readFile(path)).includes('TDAT', 0, 'latin1')).toBe(false)
      expect((await handler.readTags(path)).tags.DATE).toEqual(['1977'])
    })

    it('accepts year-month, keeping the year (v2.3 can’t store a month alone)', async () => {
      const path = await dir.put(name, make().file)
      await handler.writeTags(path, { DATE: '1977-05' })
      expect((await handler.readTags(path)).tags.DATE).toEqual(['1977'])
    })

    it('keeps an existing ID3v2.4 tag at v2.4 and writes TDRC', async () => {
      const path = await dir.put(name, withTag(id3(4, [['TIT2', 'Old']])))
      await handler.writeTags(path, { DATE: '1977-05-08' })
      const f = frames(path, mime)
      expect(f.version).toBe(4)
      expect(f.text('TDRC')).toBe('1977-05-08')
      expect((await handler.readTags(path)).tags).toMatchObject({
        TITLE: ['Old'],
        DATE: ['1977-05-08']
      })
    })

    it('replaces a date written by other software', async () => {
      const path = await dir.put(
        name,
        withTag(
          id3(3, [
            ['TYER', '1990'],
            ['TDAT', '0101']
          ])
        )
      )
      await handler.writeTags(path, { DATE: '1977-05-08' })
      expect((await handler.readTags(path)).tags.DATE).toEqual(['1977-05-08'])
    })

    it('removes the date', async () => {
      const path = await dir.put(
        name,
        withTag(
          id3(3, [
            ['TYER', '1977'],
            ['TDAT', '0805']
          ])
        )
      )
      await handler.writeTags(path, { DATE: '' })
      expect((await handler.readTags(path)).tags.DATE).toBeUndefined()
    })

    it('rejects a date without a 4-digit year, leaving the file untouched', async () => {
      const { file } = make()
      const path = await dir.put(name, file)
      await expect(handler.writeTags(path, { DATE: 'May 1977' })).rejects.toThrow(/4-digit year/)
      expect((await readFile(path)).equals(file)).toBe(true)
    })
  })

  describe('writing names', () => {
    it('keeps a "/" inside artist and album artist (e.g. AC/DC)', async () => {
      const path = await dir.put(name, make().file)
      await handler.writeTags(path, { ARTIST: 'AC/DC', ALBUMARTIST: 'Hunter/Garcia Band' })
      // Stored as one string, exactly as given (text frames are UTF-16).
      const raw = await readFile(path)
      expect(raw.includes(Buffer.from('AC/DC', 'utf16le'))).toBe(true)
      expect(raw.includes(Buffer.from('Hunter/Garcia Band', 'utf16le'))).toBe(true)
      expect((await handler.readTags(path)).tags).toMatchObject({
        ARTIST: ['AC/DC'],
        ALBUMARTIST: ['Hunter/Garcia Band']
      })
    })

    it('removes artist and album artist', async () => {
      const path = await dir.put(name, make().file)
      await handler.writeTags(path, { ARTIST: 'X', ALBUMARTIST: 'Y' })
      await handler.writeTags(path, { ARTIST: '', ALBUMARTIST: '' })
      const { tags } = await handler.readTags(path)
      expect(tags.ARTIST).toBeUndefined()
      expect(tags.ALBUMARTIST).toBeUndefined()
    })
  })

  describe('ID3v1', () => {
    it('does not add an ID3v1 tag to a file that had none', async () => {
      const path = await dir.put(name, make().file)
      await handler.writeTags(path, { TITLE: 'x', ARTIST: 'Grateful Dead' })
      const raw = await readFile(path)
      expect(raw.toString('latin1', raw.length - 128, raw.length - 125)).not.toBe('TAG')
    })

    it('keeps and updates an existing ID3v1 tag', async () => {
      const path = await dir.put(name, Buffer.concat([make().file, id3v1('Old')]))
      await handler.writeTags(path, { TITLE: 'New' })
      const raw = await readFile(path)
      expect(raw.toString('latin1', raw.length - 128, raw.length - 125)).toBe('TAG')
      expect(raw.toString('latin1', raw.length - 125, raw.length - 122)).toBe('New')
    })
  })
})
