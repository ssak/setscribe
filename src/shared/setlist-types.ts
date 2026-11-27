// Types and pure helpers shared by the main process and the renderer.

import type { FlacFileInfo } from './flac-match'

export interface SetlistQuery {
  /** Artist name. Default "Grateful Dead". */
  band?: string
  /** Show date as YYYY-MM-DD. Omit to get the artist's most recent setlist. */
  date?: string
}

export interface Track {
  title: string
  track: number
  disk: number
}

/** The show details the album title is built from. */
export interface ShowInfo {
  artist: string
  /** yyyy-mm-dd; just yyyy if only the year could be read; setlist.fm's raw value as a last resort. */
  date: string
  venue: string
  city: string
  state?: string
  country?: string
}

export interface LookupResult {
  show: ShowInfo
  tracks: Track[]
  /** Best-effort "yyyy-mm-dd Venue - City, State". */
  suggestedTitle: string
  /** Why the suggested title doesn't fit the format. Empty means it fits and can be used as-is. */
  titleIssues: string[]
}

/** What both export paths need: the show, the confirmed album title and the songs. */
export interface ExportRequest {
  show: ShowInfo
  albumTitle: string
  tracks: Track[]
}

export interface FlacFolder {
  folder: string
  /** .flac files in the folder, in natural sort order ("2.flac" before "10.flac"). */
  files: FlacFileInfo[]
}

export interface FlacWriteRequest extends ExportRequest {
  folder: string
  /** Which file gets which setlist song (by track number). Files not listed are left alone. */
  pairs: { file: string; track: number }[]
}

export interface FlacWriteResult {
  file: string
  title: string
  ok: boolean
  error?: string
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** setlist.fm's dd-MM-yyyy → yyyy-mm-dd. Returns null if it isn't a valid date. */
export function toIsoDate(eventDate: string): string | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(eventDate.trim())
  if (!m) return null
  const [, d, mo, y] = m
  const check = new Date(Date.UTC(+y, +mo - 1, +d))
  if (check.getUTCMonth() !== +mo - 1 || check.getUTCDate() !== +d) return null
  return `${y}-${mo}-${d}`
}

/** The most detailed date that can be read from setlist.fm's dd-MM-yyyy value. */
export function bestDate(eventDate: string): string {
  return toIsoDate(eventDate) ?? /\b(\d{4})\b/.exec(eventDate)?.[1] ?? eventDate
}

/**
 * Build "yyyy-mm-dd Venue - City, State" and list anything that keeps it from
 * fitting that format cleanly, so the UI can ask the user instead.
 */
export function buildAlbumTitle(show: ShowInfo): { title: string; issues: string[] } {
  const issues: string[] = []
  if (!/^\d{4}-\d{2}-\d{2}$/.test(show.date))
    issues.push(`The show date "${show.date}" isn't a valid date.`)

  const venue = show.venue.trim()
  if (!venue || /^unknown venue$/i.test(venue)) issues.push('setlist.fm doesn’t know the venue.')
  else if (venue.includes(' - '))
    issues.push('The venue name contains " - ", which makes the title ambiguous.')

  const city = show.city.trim()
  if (!city) issues.push('setlist.fm doesn’t list a city.')

  const state = show.state?.trim()
  if (!state) {
    issues.push(
      show.country
        ? `There’s no state for this venue (country: ${show.country}).`
        : 'There’s no state for this venue.'
    )
  }

  // Best-effort suggestion: fall back to the country when there's no state.
  const place = [city, state || show.country].filter(Boolean).join(', ')
  const title = `${show.date} ${venue || 'Unknown Venue'}${place ? ` - ${place}` : ''}`
  return { title, issues }
}

/**
 * Mp3tag reads one song per line and splits columns on "|", so a field must
 * not contain either; "|" becomes "/" and line breaks become spaces.
 */
function mp3tagField(value: string | number): string {
  return String(value)
    .replace(/\s*\|\s*/g, (m) => (/\s/.test(m) ? ' / ' : '/'))
    .replace(/[\r\n]+/g, ' ')
}

/** Pipe-delimited rows for Mp3tag's "Text file → Tag" import: date|album|title|track|disk */
export function formatMp3tagLines({ show, albumTitle, tracks }: ExportRequest): string[] {
  return tracks.map((t) =>
    [show.date, albumTitle, t.title, t.track, t.disk].map(mp3tagField).join('|')
  )
}
