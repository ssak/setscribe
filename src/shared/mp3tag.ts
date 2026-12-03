// Rows for Mp3tag's "Text file → Tag" import.

import { trackValue } from './tag-fields'
import type { Album } from './types'

/**
 * Makes a value safe for one column of an Mp3tag row, which splits columns on
 * "|" and rows on line breaks.
 *
 * @param value - The field's value.
 * @returns The text with "|" changed to "/" (" | " to " / ") and line breaks to spaces.
 */
function mp3tagField(value: string | number): string {
  return String(value)
    .replace(/\s*\|\s*/g, (bar) => (/\s/.test(bar) ? ' / ' : '/'))
    .replace(/[\r\n]+/g, ' ')
}

/**
 * Formats an album as rows for Mp3tag's "Text file → Tag" import.
 *
 * @param album - The album: its date, title and tracks.
 * @returns One "date|album|title|track|disc" row per track, always five
 *   columns. A track's own date or album (if it has one) is used over the album's.
 */
export function formatMp3tagLines(album: Album): string[] {
  return album.tracks.map((track) =>
    [
      trackValue(album, track, 'DATE'),
      trackValue(album, track, 'ALBUM'),
      track.title,
      track.track,
      track.disc
    ]
      .map(mp3tagField)
      .join('|')
  )
}
