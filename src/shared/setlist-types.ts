// Types and pure helpers shared by the main process and the renderer.

import type { AudioFileInfo } from './audio-match'

/** A band as setlist.fm knows it. */
export interface ArtistMatch {
  mbid: string
  name: string
  /** setlist.fm's note telling same-named bands apart, e.g. "UK punk band". */
  disambiguation?: string
}

export interface ArtistSearch {
  /** Set when exactly one band's name matches what was typed. */
  exact?: ArtistMatch
  /** Other bands that might be meant: exact name matches, then setlist.fm's best matches. */
  candidates: ArtistMatch[]
  /** Set when setlist.fm has more matches; pass it back to get them. */
  nextPage?: number
}

/** One show in a list, enough to choose it. */
export interface ShowSummary {
  /** setlist.fm's setlist id. */
  id: string
  /** yyyy-mm-dd */
  date: string
  artist: string
  venue: string
  city: string
  state?: string
  country?: string
  tour?: string
  songCount: number
}

/** What the date box can hold: nothing, a year, a year and month, or a full date. */
export type DateQuery =
  | { kind: 'any' }
  | { kind: 'year'; year: number }
  | { kind: 'month'; year: number; month: number }
  | { kind: 'day'; date: string }

/** Which shows to list for a band. */
export type ShowQuery = { year: number; month?: number } | { date: string }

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

/**
 * The album as the user has confirmed/edited it. Both export paths use this,
 * not the raw lookup, so edits to the title, artist, date or tracks apply.
 */
export interface ExportRequest {
  albumTitle: string
  artist: string
  /** Usually the same as `artist`. */
  albumArtist: string
  /** yyyy-mm-dd, or as much of it as is known (e.g. yyyy). */
  date: string
  /** In order; `track` is the 1-based position. */
  tracks: Track[]
}

export interface AudioFolder {
  folder: string
  /** .flac files in the folder, in natural sort order ("2.flac" before "10.flac"). */
  files: AudioFileInfo[]
}

/** Exactly which tags to write into which files. An empty value removes that tag. */
export interface AudioWriteRequest {
  folder: string
  files: { file: string; tags: Record<string, string> }[]
}

export interface AudioWriteResult {
  file: string
  ok: boolean
  error?: string
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Read the date box: "" (any date), "1977", "1977-05" or "1977-05-08".
 * Single-digit months and days are accepted ("1977-5-8"). Returns null if
 * the text isn't one of those or isn't a real date.
 */
export function parseDateQuery(input: string): DateQuery | null {
  const text = input.trim()
  if (text === '') return { kind: 'any' }
  let m = /^(\d{4})$/.exec(text)
  if (m) return { kind: 'year', year: Number(m[1]) }
  m = /^(\d{4})-(\d{1,2})$/.exec(text)
  if (m) {
    const month = Number(m[2])
    return month >= 1 && month <= 12 ? { kind: 'month', year: Number(m[1]), month } : null
  }
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text)
  if (m) {
    const [y, mo, d] = [m[1], m[2].padStart(2, '0'), m[3].padStart(2, '0')]
    const iso = toIsoDate(`${d}-${mo}-${y}`)
    return iso ? { kind: 'day', date: iso } : null
  }
  return null
}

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
export function formatMp3tagLines({ date, albumTitle, tracks }: ExportRequest): string[] {
  return tracks.map((t) => [date, albumTitle, t.title, t.track, t.disk].map(mp3tagField).join('|'))
}
