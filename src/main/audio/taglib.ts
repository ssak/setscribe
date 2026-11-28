// Shared plumbing for the formats written with node-taglib-sharp (ID3 for
// MP3/AAC, and MP4). The library's generic tag covers most fields; each
// format module supplies hooks for the fields it needs to handle itself.
//
// Writes go to a temp copy (see safe-write), are read back and checked, and
// only then replace the original.

import { constants } from 'node:fs'
import { copyFile } from 'node:fs/promises'
import { File as TagFile, ReadStyle } from 'node-taglib-sharp'
import { TAG_KEYS, type ExistingTags } from '../../shared/tag-fields'
import { replaceViaTemp } from './safe-write'
import type { AudioTags, TagHandler } from './types'

export interface TaglibFormat {
  /** The library's file type, e.g. "taglib/mp3". */
  mime: string
  /** Human-readable codec for a file of this format. */
  codec(file: TagFile): string
  /** Values the generic tag can't read correctly (undefined = not set). */
  readFields(file: TagFile): Record<string, string | undefined>
  /** Create the format's own tag before fields are set. */
  beginWrite(file: TagFile): void
  /** Set one field the generic tag can't (or can't fully) handle. Called for every key. */
  writeField(file: TagFile, key: string, value: string): void
  /** Last changes before saving. */
  finishWrite?(file: TagFile): void
  /** Fix up the temp copy before the library opens it. */
  prepareCopy?(tmp: string): Promise<void>
  /** Values a field may read back as (when the format can't store it exactly). */
  readBackAs?(key: string, value: string): string[]
}

function open(path: string, format: TaglibFormat, style = ReadStyle.Average): TagFile {
  return TagFile.createFromPath(path, format.mime, style)
}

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

function toNumber(label: string, value: string): number {
  if (value === '') return 0
  const n = Number(value)
  if (!Number.isInteger(n) || n < 0) {
    throw new Error(`${label} must be a whole number, got "${value}".`)
  }
  return n
}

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
    }
    format.writeField(file, key, value)
  }
  format.finishWrite?.(file)
}

/** Check that what was written reads back the same; throws otherwise. */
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

/** A TagHandler for a format written with node-taglib-sharp. */
export function taglibHandler(format: TaglibFormat): TagHandler {
  return {
    async readTags(path) {
      return readTaglib(path, format)
    },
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
