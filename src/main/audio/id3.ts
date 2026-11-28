// MP3 and AAC: ID3v2 tags (raw ADTS .aac files carry ID3v2 in front of the
// stream, just like MP3s), written with node-taglib-sharp.
//
// Two things the library gets wrong, handled here:
// - Dates. ID3v2.3 stores the year in TYER and day+month in TDAT as DDMM; the
//   library writes TDAT as MMDD. We write and read these frames ourselves.
//   Files already tagged ID3v2.4 get the full date in TDRC.
// - "/" in names. ID3v2.3 uses "/" to separate multiple values, so the
//   library splits "AC/DC" into two artists. We read and write the artist,
//   album artist and composer frames as whole strings.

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

const id3Of = (file: TagFile): Id3v2Tag | undefined =>
  file.getTag(TagTypes.Id3v2, false) as Id3v2Tag | undefined

/**
 * An ID3v2 text frame as one string. In ID3v2.3 the library splits these
 * frames on "/", so "AC/DC" arrives as ["AC", "DC"]; joining with "/" gives
 * back exactly what's stored.
 */
export function id3Text(id3: Id3v2Tag, frame: Id3v2FrameIdentifier): string | undefined {
  const [f] = id3.getFramesByIdentifier<Id3v2TextInformationFrame>(
    Id3v2FrameClassType.TextInformationFrame,
    frame
  )
  if (!f || f.text.length === 0) return undefined
  return f.text.join(id3.version <= 3 ? '/' : '; ')
}

/** Set an ID3v2 text frame to exactly one value, so "AC/DC" isn't split on "/". */
function setId3Text(id3: Id3v2Tag, frame: Id3v2FrameIdentifier, value: string): void {
  id3.removeFrames(frame)
  if (value) id3.setTextFrame(frame, value)
}

/** A date from ID3v2: TDRC (v2.4), or TYER + TDAT (v2.3; TDAT is DDMM per the spec). */
export function readId3Date(id3: Id3v2Tag): string | undefined {
  const tdrc = id3.getTextAsString(Id3v2FrameIdentifiers.TDRC)
  if (tdrc) return tdrc
  const year = id3.getTextAsString(Id3v2FrameIdentifiers.TYER)
  if (!year) return undefined
  const tdat = id3.getTextAsString(Id3v2FrameIdentifiers.TDAT)
  const m = tdat ? /^(\d{2})(\d{2})$/.exec(tdat) : null
  return m ? `${year}-${m[2]}-${m[1]}` : year
}

export function setId3Date(id3: Id3v2Tag, value: string): void {
  for (const id of [
    Id3v2FrameIdentifiers.TDRC,
    Id3v2FrameIdentifiers.TYER,
    Id3v2FrameIdentifiers.TDAT,
    Id3v2FrameIdentifiers.TIME
  ]) {
    id3.removeFrames(id)
  }
  if (value === '') return
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(value)
  if (!m) {
    throw new Error(`The date must start with a 4-digit year for MP3/AAC files, got "${value}".`)
  }
  if (id3.version === 4) {
    id3.setTextFrame(Id3v2FrameIdentifiers.TDRC, value)
  } else {
    id3.setTextFrame(Id3v2FrameIdentifiers.TYER, m[1])
    if (m[2] && m[3]) id3.setTextFrame(Id3v2FrameIdentifiers.TDAT, `${m[3]}${m[2]}`)
  }
}

function id3Format(mime: string, codec: string): TaglibFormat {
  const hadId3v1 = new WeakMap<TagFile, boolean>()
  return {
    mime,
    codec: () => codec,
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
    beginWrite(file) {
      hadId3v1.set(file, (file.tagTypesOnDisk & TagTypes.Id3v1) !== 0)
      file.getTag(TagTypes.Id3v2, true)
    },
    writeField(file, key, value) {
      const id3 = id3Of(file)!
      if (key === 'ARTIST') setId3Text(id3, Id3v2FrameIdentifiers.TPE1, value)
      else if (key === 'ALBUMARTIST') setId3Text(id3, Id3v2FrameIdentifiers.TPE2, value)
      else if (key === 'DATE') setId3Date(id3, value)
    },
    finishWrite(file) {
      // Don't add an ID3v1 tag to a file that didn't have one.
      if (!hadId3v1.get(file)) file.removeTags(TagTypes.Id3v1)
    },
    // ID3v2.3 has no way to store just year + month, so "1977-05" keeps the year.
    readBackAs: (key, value) =>
      key === 'DATE' && /^\d{4}-\d{2}$/.test(value) ? [value.slice(0, 4), value] : [value]
  }
}

/** MP3 files: ID3v2. */
export const mp3 = taglibHandler(id3Format('taglib/mp3', 'MP3'))

/** Raw ADTS AAC files: ID3v2 in front of the stream. */
export const aac = taglibHandler(id3Format('taglib/aac', 'AAC'))
