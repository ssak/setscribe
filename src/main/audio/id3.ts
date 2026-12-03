// MP3 and AAC: ID3v2 tags (raw ADTS .aac files carry ID3v2 in front of the
// stream, just like MP3s), written with node-taglib-sharp.
//
// Two things the library gets wrong, handled here:
// - Dates. ID3v2.3 stores the year in TYER and day+month in TDAT as DDMM; the
//   library writes TDAT as MMDD. We write and read these frames ourselves.
//   Files already tagged ID3v2.4 get the full date in TDRC.
// - "/" in names. ID3v2.3 uses "/" to separate multiple values, so the
//   library splits "AC/DC" into two artists. We read the artist, album artist
//   and composer frames, and write the artist and album artist frames, as
//   whole strings.

import {
  Id3v2FrameClassType,
  Id3v2FrameIdentifiers,
  TagTypes,
  type File as TagFile,
  type Id3v2FrameIdentifier,
  type Id3v2Tag,
  type Id3v2TextInformationFrame
} from 'node-taglib-sharp'
import { taglibHandler, type TaglibFormat } from './taglib'

/**
 * Gets a file's ID3v2 tag without creating one.
 *
 * @param file - An open MP3 or AAC file.
 * @returns The ID3v2 tag, or undefined if the file has none.
 */
const id3Of = (file: TagFile): Id3v2Tag | undefined =>
  file.getTag(TagTypes.Id3v2, false) as Id3v2Tag | undefined

/**
 * Reads an ID3v2 text frame as one string. In ID3v2.3 the library splits these
 * frames on "/" (the spec's separator), so "AC/DC" arrives as ["AC", "DC"];
 * joining with "/" gives back exactly what's stored. ID3v2.4 values are joined
 * with "; ".
 *
 * @param id3 - The file's ID3v2 tag.
 * @param frame - Which frame, e.g. TPE1 (artist).
 * @returns The frame's text, or undefined if the frame is missing or empty.
 */
export function id3Text(id3: Id3v2Tag, frame: Id3v2FrameIdentifier): string | undefined {
  const [textFrame] = id3.getFramesByIdentifier<Id3v2TextInformationFrame>(
    Id3v2FrameClassType.TextInformationFrame,
    frame
  )
  if (!textFrame || textFrame.text.length === 0) return undefined
  return textFrame.text.join(id3.version <= 3 ? '/' : '; ')
}

/**
 * Sets an ID3v2 text frame to exactly one value, so "AC/DC" isn't split on "/".
 *
 * @param id3 - The file's ID3v2 tag.
 * @param frame - Which frame, e.g. TPE2 (album artist).
 * @param value - The new text; empty removes the frame.
 */
function setId3Text(id3: Id3v2Tag, frame: Id3v2FrameIdentifier, value: string): void {
  id3.removeFrames(frame)
  if (value) id3.setTextFrame(frame, value)
}

/**
 * Reads a recording date from ID3v2: TDRC (v2.4), or TYER + TDAT (v2.3, where
 * TDAT is day then month, DDMM, per the spec).
 *
 * @param id3 - The file's ID3v2 tag.
 * @returns "yyyy-mm-dd", just "yyyy" when there's no usable TDAT, the TDRC text as stored, or undefined if there's no date.
 */
export function readId3Date(id3: Id3v2Tag): string | undefined {
  const tdrc = id3.getTextAsString(Id3v2FrameIdentifiers.TDRC)
  if (tdrc) return tdrc
  const year = id3.getTextAsString(Id3v2FrameIdentifiers.TYER)
  if (!year) return undefined
  const tdat = id3.getTextAsString(Id3v2FrameIdentifiers.TDAT)
  const dayMonth = tdat ? /^(\d{2})(\d{2})$/.exec(tdat) : null
  if (!dayMonth) return year
  const [, day, month] = dayMonth
  return `${year}-${month}-${day}`
}

/**
 * Writes a recording date, replacing any date frames already there. ID3v2.4
 * tags get TDRC as given; ID3v2.3 tags get TYER plus TDAT in the spec's DDMM
 * order (the library on its own would write MMDD).
 *
 * @param id3 - The file's ID3v2 tag.
 * @param value - "yyyy", "yyyy-mm" or "yyyy-mm-dd"; empty removes the date.
 * @throws If the value doesn't start with a 4-digit year.
 */
export function setId3Date(id3: Id3v2Tag, value: string): void {
  for (const dateFrame of [
    Id3v2FrameIdentifiers.TDRC,
    Id3v2FrameIdentifiers.TYER,
    Id3v2FrameIdentifiers.TDAT,
    Id3v2FrameIdentifiers.TIME
  ]) {
    id3.removeFrames(dateFrame)
  }
  if (value === '') return
  const dateParts = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(value)
  if (!dateParts) {
    throw new Error(`The date must start with a 4-digit year for MP3/AAC files, got "${value}".`)
  }
  const [, year, month, day] = dateParts
  if (id3.version === 4) {
    id3.setTextFrame(Id3v2FrameIdentifiers.TDRC, value)
  } else {
    id3.setTextFrame(Id3v2FrameIdentifiers.TYER, year)
    if (month && day) id3.setTextFrame(Id3v2FrameIdentifiers.TDAT, `${day}${month}`)
  }
}

/**
 * Builds the taglib hooks for an ID3v2 format (MP3 or raw ADTS AAC).
 *
 * @param mime - The library's file type, e.g. "taglib/mp3".
 * @param codec - The codec name to report, e.g. "MP3".
 * @returns Hooks for {@link taglibHandler}.
 */
function id3Format(mime: string, codec: string): TaglibFormat {
  /** Whether each file being written had an ID3v1 tag before. */
  const hadId3v1 = new WeakMap<TagFile, boolean>()
  return {
    mime,
    /**
     * Names the codec.
     *
     * @returns The codec given to {@link id3Format}.
     */
    codec: () => codec,
    /**
     * Reads the fields the generic tag gets wrong: artist, album artist and
     * composer as whole strings, and the date from its own frames.
     *
     * @param file - An open MP3 or AAC file.
     * @returns Those fields' values (undefined when not set); empty if the file has no ID3v2 tag.
     */
    readFields(file) {
      const id3 = id3Of(file)
      if (!id3) return {}
      return {
        ARTIST: id3Text(id3, Id3v2FrameIdentifiers.TPE1),
        ALBUMARTIST: id3Text(id3, Id3v2FrameIdentifiers.TPE2),
        COMPOSER: id3Text(id3, Id3v2FrameIdentifiers.TCOM),
        DATE: readId3Date(id3)
      }
    },
    /**
     * Notes whether the file already had an ID3v1 tag, then makes sure it has an ID3v2 tag.
     *
     * @param file - The temp copy being written.
     */
    beginWrite(file) {
      hadId3v1.set(file, (file.tagTypesOnDisk & TagTypes.Id3v1) !== 0)
      file.getTag(TagTypes.Id3v2, true)
    },
    /**
     * Writes artist, album artist and date through their own frames (other
     * fields are handled by the generic tag).
     *
     * @param file - The temp copy being written.
     * @param key - Field key, e.g. ARTIST.
     * @param value - New value; empty removes it.
     */
    writeField(file, key, value) {
      const id3 = id3Of(file)!
      if (key === 'ARTIST') setId3Text(id3, Id3v2FrameIdentifiers.TPE1, value)
      else if (key === 'ALBUMARTIST') setId3Text(id3, Id3v2FrameIdentifiers.TPE2, value)
      else if (key === 'DATE') setId3Date(id3, value)
    },
    /**
     * Removes the ID3v1 tag the library adds by default, unless the file had one before.
     *
     * @param file - The temp copy being written.
     */
    finishWrite(file) {
      // Don't add an ID3v1 tag to a file that didn't have one.
      if (!hadId3v1.get(file)) file.removeTags(TagTypes.Id3v1)
    },
    /**
     * Says what a written value may read back as. ID3v2.3 can't store a year and
     * month without a day, so "1977-05" reads back as "1977".
     *
     * @param key - Field key.
     * @param value - The value written.
     * @returns The values that count as a correct read-back.
     */
    readBackAs: (key, value) =>
      key === 'DATE' && /^\d{4}-\d{2}$/.test(value) ? [value.slice(0, 4), value] : [value]
  }
}

/** MP3 files: ID3v2. */
export const mp3 = taglibHandler(id3Format('taglib/mp3', 'MP3'))

/** Raw ADTS AAC files: ID3v2 in front of the stream. */
export const aac = taglibHandler(id3Format('taglib/aac', 'AAC'))
