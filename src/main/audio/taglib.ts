// Shared plumbing for the formats written with node-taglib-sharp (ID3 for
// MP3/AAC, and MP4). The library's generic tag covers most fields; each
// format module supplies hooks for the fields it needs to handle itself.
//
// Writes go to a temp copy (see safe-write), are read back and checked, and
// only then replace the original.

import { constants } from 'node:fs'
import { copyFile } from 'node:fs/promises'
import { File as TagFile, ReadStyle } from 'node-taglib-sharp'
import { TAG_KEYS } from '../../shared/tag-fields'
import type { ExistingTags } from '../../shared/types'
import { replaceViaTemp } from './safe-write'
import type { AudioTags, TagHandler } from './types'

export interface TaglibFormat {
  /** The library's file type, e.g. "taglib/mp3". */
  mime: string
  /**
   * Names the codec of an open file.
   *
   * @param file - An open file of this format.
   * @returns A readable codec name, e.g. "MP3" or "ALAC (M4A)".
   */
  codec(file: TagFile): string
  /**
   * Reads the fields the library's generic tag can't read correctly.
   *
   * @param file - An open file of this format.
   * @returns Values by key; undefined means "not set" (for DATE: fall back to the generic year).
   */
  readFields(file: TagFile): Record<string, string | undefined>
  /**
   * Prepares a file for writing, e.g. by creating the format's own tag.
   *
   * @param file - The temp copy being written.
   */
  beginWrite(file: TagFile): void
  /**
   * Sets one field the generic tag can't (or can't fully) handle. Called for every key.
   *
   * @param file - The temp copy being written.
   * @param key - Field key, e.g. DATE.
   * @param value - New value; empty removes it.
   */
  writeField(file: TagFile, key: string, value: string): void
  /**
   * Makes last changes before saving.
   *
   * @param file - The temp copy being written.
   */
  finishWrite?(file: TagFile): void
  /**
   * Fixes up the temp copy before the library opens it.
   *
   * @param tmp - Path of the temp copy.
   * @returns Resolves when the copy is ready.
   */
  prepareCopy?(tmp: string): Promise<void>
  /**
   * Says what a field may read back as when the format can't store it exactly.
   *
   * @param key - Field key.
   * @param value - The value written.
   * @returns The values that count as a correct read-back.
   */
  readBackAs?(key: string, value: string): string[]
}

/**
 * Opens a file with node-taglib-sharp as the given format.
 *
 * @param path - Path of the file.
 * @param format - Which format to treat it as.
 * @param style - How much of the audio properties to read (codec, length).
 * @returns The open file; call `dispose()` when done.
 */
function open(path: string, format: TaglibFormat, style = ReadStyle.Average): TagFile {
  return TagFile.createFromPath(path, format.mime, style)
}

/**
 * Reads a file's tags: the generic fields (title, numbers, album, artists,
 * genre, composer, comment), with the format's own readings taking priority.
 *
 * @param path - Path of the file.
 * @param format - Its format's hooks.
 * @returns Non-empty tags by Vorbis-style key, and the codec name.
 * @throws If the library can't read the file.
 */
function readTaglib(path: string, format: TaglibFormat): AudioTags {
  const file = open(path, format)
  try {
    const t = file.tag
    const values: Record<string, (string | number | undefined)[]> = {
      TITLE: [t.title],
      TRACKNUMBER: [t.track],
      TRACKTOTAL: [t.trackCount],
      DISCNUMBER: [t.disc],
      DISCTOTAL: [t.discCount],
      ALBUM: [t.album],
      ARTIST: t.performers ?? [],
      ALBUMARTIST: t.albumArtists ?? [],
      DATE: [t.year],
      GENRE: t.genres ?? [],
      COMPOSER: t.composers ?? [],
      COMMENT: [t.comment]
    }
    for (const [key, value] of Object.entries(format.readFields(file))) {
      if (value !== undefined) values[key] = [value]
      else if (key !== 'DATE') values[key] = []
    }
    const tags: ExistingTags = {}
    for (const [key, list] of Object.entries(values)) {
      const clean = list.filter((v) => v !== undefined && v !== '' && v !== 0).map(String)
      if (clean.length > 0) tags[key] = clean
    }
    return { tags, codec: format.codec(file) }
  } finally {
    file.dispose()
  }
}

/**
 * Converts a number field for the library.
 *
 * @param label - Field name for the error message, e.g. "Track".
 * @param value - The text; empty means "remove".
 * @returns The number, or 0 to remove the field.
 * @throws If the text isn't a whole number of 0 or more.
 */
function toNumber(label: string, value: string): number {
  if (value === '') return 0
  const n = Number(value)
  if (!Number.isInteger(n) || n < 0) {
    throw new Error(`${label} must be a whole number, got "${value}".`)
  }
  return n
}

/**
 * Sets the requested fields on an open file: generic fields through the
 * library's tag, then each field through the format's own hook.
 *
 * @param file - The temp copy being written.
 * @param format - Its format's hooks.
 * @param tags - Values by key; empty removes.
 * @throws If a key isn't one this app writes, or a number field isn't a whole number.
 */
function applyTags(file: TagFile, format: TaglibFormat, tags: Record<string, string>): void {
  format.beginWrite(file)
  const t = file.tag
  for (const [key, value] of Object.entries(tags)) {
    if (!TAG_KEYS.has(key)) throw new Error(`"${key}" isn’t a field this app writes.`)
    switch (key) {
      case 'TITLE':
        t.title = value
        break
      case 'ALBUM':
        t.album = value
        break
      case 'ARTIST':
        t.performers = value ? [value] : []
        break
      case 'ALBUMARTIST':
        t.albumArtists = value ? [value] : []
        break
      case 'TRACKNUMBER':
        t.track = toNumber('Track', value)
        break
      case 'TRACKTOTAL':
        t.trackCount = toNumber('Track total', value)
        break
      case 'DISCNUMBER':
        t.disc = toNumber('Disc', value)
        break
      case 'DISCTOTAL':
        t.discCount = toNumber('Disc total', value)
        break
      case 'GENRE':
        t.genres = value ? [value] : []
        break
    }
    format.writeField(file, key, value)
  }
  format.finishWrite?.(file)
}

/**
 * Checks that every written field reads back as intended.
 *
 * @param path - Path of the written temp copy.
 * @param format - Its format's hooks.
 * @param tags - The values that were written.
 * @throws If any field reads back differently.
 */
function verifyWritten(path: string, format: TaglibFormat, tags: Record<string, string>): void {
  const { tags: after } = readTaglib(path, format)
  for (const [key, value] of Object.entries(tags)) {
    const got = after[key]?.join('; ') ?? ''
    const want = /NUMBER|TOTAL/.test(key) && value !== '' ? String(Number(value)) : value
    const acceptable = format.readBackAs?.(key, want) ?? [want]
    if (!acceptable.includes(got)) {
      throw new Error(`${key} didn’t save correctly (wrote "${want}", read "${got}").`)
    }
  }
}

/**
 * Makes a {@link TagHandler} for a format written with node-taglib-sharp.
 *
 * @param format - The format's hooks.
 * @returns A handler whose writes go to a temp copy, are verified, and then replace the original.
 */
export function taglibHandler(format: TaglibFormat): TagHandler {
  return {
    /**
     * Reads a file's tags.
     *
     * @param path - Path of the file.
     * @returns Its tags and codec name.
     * @throws If the file can't be read.
     */
    async readTags(path) {
      return readTaglib(path, format)
    },
    /**
     * Writes tags via a temp copy: copy, prepare, set fields, save, read back and
     * check, then replace the original.
     *
     * @param path - Path of the file.
     * @param tags - Values by key; empty removes.
     * @returns Resolves once the original has been replaced.
     * @throws If any step fails (the original is then unchanged).
     */
    async writeTags(path, tags) {
      await replaceViaTemp(path, async (tmp) => {
        await copyFile(path, tmp, constants.COPYFILE_EXCL)
        await format.prepareCopy?.(tmp)
        const file = open(tmp, format, ReadStyle.None)
        try {
          applyTags(file, format, tags)
          file.save()
        } finally {
          file.dispose()
        }
        verifyWritten(tmp, format, tags)
      })
    }
  }
}
