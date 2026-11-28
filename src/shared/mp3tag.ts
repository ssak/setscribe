// Rows for Mp3tag's "Text file → Tag" import.

import type { Album } from './types'

/**
 * Makes a value safe for one column of an Mp3tag row, which splits columns on
 * "|" and rows on line breaks.
 *
 * @param value - The field's value.
 * @returns The text with "|" changed to "/" and line breaks to spaces.
 */
function mp3tagField(value: string | number): string {
  return String(value)
    .replace(/\s*\|\s*/g, (m) => (/\s/.test(m) ? ' / ' : '/'))
    .replace(/[\r\n]+/g, ' ')
}

/**
 * Formats an album as rows for Mp3tag's "Text file → Tag" import.
 *
 * @param album - The album's date, title and tracks.
 * @returns One "date|album|title|track|disc" row per track, always five columns.
 */
export function formatMp3tagLines({ date, albumTitle, tracks }: Album): string[] {
  return tracks.map((t) => [date, albumTitle, t.title, t.track, t.disc].map(mp3tagField).join('|'))
}
