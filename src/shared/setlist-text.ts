// Reading a setlist from a text file kept beside a recording, such as the
// "info" files that come with tapes from etree.org and the Live Music Archive.
// Their layout varies from taper to taper, so this reads what it can:
//
//   Grateful Dead                       ← artist (the line before the date)
//   November 06, 1977                   ← date, in any common form
//   Broome County Veterans Memorial Arena
//   Binghamton, NY                      ← venue, then "City, ST"
//   …
//   s1t01 - Mississippi Half Step  4:52 ← tracks: "d1t01", "s1t01",
//   s1t02 - Jack Straw ->                  "101-d1t01", "101", "01", "1." or
//   …                                      "1)", then the title
//
// Checksums, shntool length tables and notes are left out.

import { MONTH_NAMES, toIsoDate } from './dates'
import { fullYear } from './folder-hints'
import type { TextSetlist, TextTrack } from './types'

export type { TextSetlist, TextTrack }

/** A track line: an id (and a separator), then the title. */
const TRACK_LINE =
  /^\s*(?:[-*•]\s*)?(?:(\d{3})\s*-+\s*)?(?:(?:cd|d|disc|s|set)\s*(\d{1,2})\s*[-_ .]?\s*t(?:rack)?\s*(\d{1,3})|(\d{1,3}))(?:\s*[-.):*]+\s*|\s+)(?:\d{1,2}\s*[-.]\s+)?(\S.*)$/i

/** Lines that only look like tracks: checksums, length tables, file names, totals. */
const NOT_A_TRACK =
  /\.(wav|flac|shn|mp3|aiff?|md5|ffp|st5)\b|\b\d+\s*B\b|\[shntool\]|totals? for|^[0-9a-f]{32}\b|^\d+:\d{2}/i

/** A time at the end of a line: "4:23", "(4:59)", "[5:53]", "1:02:33.12". */
const TRAILING_TIME = /[\s\t]*[[(]?\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?[\])]?\s*$/

/** Segue and other marks around a title: "->", ">", "//", "*", "~", "#". */
const TRAILING_MARKS = /\s*(?:-+>|=+>|~>|>+|\/\/+|\*+|#+|\^+|%+|@+|\+)\s*$/
const LEADING_MARKS = /^\s*(?:-+>|>+|\/+|\*+|[[(]\d{1,2}:\d{2}(?::\d{2})?[\])])\s*/
/** "[enc]", "E:", "Encore:" before a title. */
const ENCORE = /^\s*(?:\[\s*enc(?:ore)?\s*\]|\(\s*enc(?:ore)?\s*\)|enc(?:ore)?\s*:|e\s*:)\s*/i

/**
 * Cleans a title as written in the text: drops its time, segue marks and
 * encore marker.
 *
 * @param raw - The text after the track's number.
 * @returns The title, e.g. "Scarlet Begonias" from "Scarlet Begonias -> (9:59)".
 */
export function cleanTitle(raw: string): string {
  let title = raw.replace(/\t+/g, ' ')
  for (let i = 0; i < 4; i++) {
    const before = title
    title = title.replace(TRAILING_TIME, '').replace(TRAILING_MARKS, '').replace(ENCORE, '')
    title = title.replace(LEADING_MARKS, '')
    if (title === before) break
  }
  return title.replace(/\s+/g, ' ').trim()
}

/** How a track line's number is written, so stray lines in another style can be told apart. */
type Style = 'number-disc-track' | 'disc-track' | 'three-digit' | 'number'

/** One line that looks like a track. */
interface Candidate extends TextTrack {
  style: Style
  /** The separator after the number, for plain numbers: "-", ".", ")" or " ". */
  separator: string
  /** What identifies the line: its 3-digit number ("101-d1t01") or its disc and track. */
  id?: string
}

/**
 * Reads a line as a track, if it is one.
 *
 * @param line - One line of the file.
 * @returns The track and how it's numbered, or null.
 */
function readTrackLine(line: string): Candidate | null {
  if (line.length > 120 || NOT_A_TRACK.test(line.trim())) return null
  const m = TRACK_LINE.exec(line)
  if (!m) return null
  const [, prefix, disc, track, plain, rest] = m
  const title = cleanTitle(rest)
  // A title has letters; long lines are prose (notes and footnotes).
  if (!/[A-Za-z]{2}/.test(title) || title.length > 80) return null
  const separator = /^\s*\d{1,3}\s*([-.):])/.exec(line.replace(/^\s*(?:[-*•]\s*)?/, ''))?.[1] ?? ' '
  if (disc !== undefined) {
    const style = prefix ? 'number-disc-track' : 'disc-track'
    // Either part of "101-d1t01" may have a typo, so a line only repeats if both do.
    const id = `${prefix ?? ''}-${Number(disc)}-${Number(track)}`
    return { title, disc: Number(disc), track: Number(track), style, separator, id }
  }
  const number = prefix ?? plain
  if (/^\d{3}$/.test(number) && Number(number) % 100 > 0) {
    return {
      title,
      disc: Math.floor(Number(number) / 100),
      track: Number(number) % 100,
      style: 'three-digit',
      separator,
      id: number
    }
  }
  return { title, style: 'number', separator }
}

/**
 * Picks out the track list: the lines in the style most of them share, so
 * numbered notes ("1) Traffic was confirmed…") written another way are left out.
 *
 * @param lines - The file's lines.
 * @returns The tracks, in order, and the index of the first one's line (-1 if none).
 */
function readTracks(lines: string[]): { tracks: TextTrack[]; first: number } {
  const found = lines.map((line, i) => ({ i, c: readTrackLine(line) }))
  const candidates = found.filter((f): f is { i: number; c: Candidate } => f.c !== null)
  const key = ({ style, separator }: Candidate): string =>
    style === 'number' ? `number${separator}` : style
  const counts = new Map<string, number>()
  for (const { c } of candidates) counts.set(key(c), (counts.get(key(c)) ?? 0) + 1)
  let best: string | undefined
  for (const [k, n] of counts) if (!best || n > counts.get(best)!) best = k
  // Notes often mention tracks again ("d1t02 - removed click"): keep each one's first line.
  const seen = new Set<string>()
  const chosen = candidates.filter(({ c }) => {
    if (key(c) !== best) return false
    if (c.id === undefined) return true
    if (seen.has(c.id)) return false
    seen.add(c.id)
    return true
  })
  if (chosen.length < 2) return { tracks: [], first: -1 }
  return {
    tracks: chosen.map(({ c }) =>
      c.disc !== undefined ? { title: c.title, disc: c.disc, track: c.track } : { title: c.title }
    ),
    first: chosen[0].i
  }
}

const MONTHS = MONTH_NAMES.map((m) => m.toLowerCase())

/**
 * Makes a yyyy-mm-dd date from its parts, if they make a real date.
 *
 * @param year - Two or four digits.
 * @param month - 1–12.
 * @param day - 1–31.
 * @returns The date, or undefined.
 */
function isoDate(year: string, month: number, day: number): string | undefined {
  const y = year.length === 2 ? String(fullYear(year)) : year
  const d = toIsoDate(`${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}-${y}`)
  return d ?? undefined
}

/**
 * Finds a date in a header line: "November 06, 1977", "Nov 6 1977",
 * "6 November 1977", "1977-11-06", "11/6/77" or "11-06-1977".
 *
 * @param line - One line of the header.
 * @returns The date and where it starts in the line, or undefined.
 */
export function findDate(line: string): { date: string; at: number } | undefined {
  // Not inside a file or folder name such as "gd77-11-06.sbd…".
  const text = line.replace(/\b[a-z]{2,4}\d{2,4}[-._]\d{2}[-._]\d{2}\S*/gi, (s) =>
    ' '.repeat(s.length)
  )
  let m = /\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/.exec(text)
  if (m) {
    const month = MONTHS.findIndex((name) => name.startsWith(m![1].toLowerCase())) + 1
    const date = month > 0 && m[1].length >= 3 ? isoDate(m[3], month, Number(m[2])) : undefined
    if (date) return { date, at: m.index }
  }
  m = /\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/.exec(text)
  if (m) {
    const month = MONTHS.findIndex((name) => name.startsWith(m![2].toLowerCase())) + 1
    const date = month > 0 ? isoDate(m[3], month, Number(m[1])) : undefined
    if (date) return { date, at: m.index }
  }
  m = /(?<![\d.])(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?![\d.])/.exec(text)
  if (m) {
    const date = isoDate(m[1], Number(m[2]), Number(m[3]))
    if (date) return { date, at: m.index }
  }
  m = /(?<![\d./-])(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?![\d./-])/.exec(text)
  if (m) {
    const date = isoDate(m[3], Number(m[1]), Number(m[2]))
    if (date) return { date, at: m.index }
  }
  return undefined
}

/**
 * "City, ST", "City ST" or "City, Country", alone or after the venue
 * ("Fox Theater, St. Louis MO").
 */
const PLACE =
  /^(.*?),?\s*([A-Z][A-Za-z.' -]{1,40}?)(?:,\s*([A-Z]{2}|[A-Z][a-z]+(?: [A-Z][a-z]+){0,2})|\s+([A-Z]{2}))\.?\s*$/

/** Lines in a header that aren't the show's details. */
const NOT_DETAILS =
  /\b(flac|shn|shnid|shind|etree|sbd|aud|matrix|lineage|source|transfer|taper|seed|md5|ffp|st5|dat|cd|tagged|encoded|disc|set|generation|gen)\b|[:@<>=_]|https?:|^\W*$/i

/** A labelled header line: "Venue: Fillmore East", "CITY San Francisco". */
const LABELLED = /^(band|artist|date|venue|location|city|state)\b\s*[:=-]?\s+(\S.*)$/i

/** Where a show can be, after "City, ": a US state, Canadian province or country. */
const REGIONS = new Set(
  [
    'Alabama',
    'Alaska',
    'Arizona',
    'Arkansas',
    'California',
    'Colorado',
    'Connecticut',
    'Delaware',
    'Florida',
    'Georgia',
    'Hawaii',
    'Idaho',
    'Illinois',
    'Indiana',
    'Iowa',
    'Kansas',
    'Kentucky',
    'Louisiana',
    'Maine',
    'Maryland',
    'Massachusetts',
    'Michigan',
    'Minnesota',
    'Mississippi',
    'Missouri',
    'Montana',
    'Nebraska',
    'Nevada',
    'New Hampshire',
    'New Jersey',
    'New Mexico',
    'New York',
    'North Carolina',
    'North Dakota',
    'Ohio',
    'Oklahoma',
    'Oregon',
    'Pennsylvania',
    'Rhode Island',
    'South Carolina',
    'South Dakota',
    'Tennessee',
    'Texas',
    'Utah',
    'Vermont',
    'Virginia',
    'Washington',
    'West Virginia',
    'Wisconsin',
    'Wyoming',
    'Alberta',
    'British Columbia',
    'Manitoba',
    'Nova Scotia',
    'Ontario',
    'Quebec',
    'Canada',
    'Australia',
    'Austria',
    'Belgium',
    'Brazil',
    'Denmark',
    'Egypt',
    'England',
    'France',
    'Germany',
    'Holland',
    'Ireland',
    'Italy',
    'Jamaica',
    'Japan',
    'Luxembourg',
    'Mexico',
    'Netherlands',
    'Norway',
    'Scotland',
    'Spain',
    'Sweden',
    'Switzerland',
    'UK',
    'USA',
    'Wales',
    'West Germany'
  ].map((r) => r.toLowerCase())
)

/**
 * Reads a venue and place from a line, if it has a place.
 *
 * @param line - e.g. "Fox Theater, St. Louis MO" or "Olympia Theatre - Paris, France".
 * @returns The venue (if on the line), city and state; undefined if there's no place.
 */
function readPlace(line: string): { venue?: string; city: string; state: string } | undefined {
  const place = PLACE.exec(line.replace(/,\s*$/, ''))
  if (!place) return undefined
  const [, venueBefore, city, state, bareState] = place
  // After a comma, a word that isn't a state or country is more of the venue ("Gym, Colgate University").
  if (state && !/^[A-Z]{2}$/.test(state) && !REGIONS.has(state.toLowerCase())) return undefined
  // "Olympia Theatre - Paris, France": the venue comes before " - ".
  const dash = city.lastIndexOf(' - ')
  const venue = (
    venueBefore.replace(/[,\s-]+$/, '') || (dash < 0 ? '' : city.slice(0, dash))
  ).trim()
  return {
    ...(venue ? { venue } : {}),
    city: (dash < 0 ? city : city.slice(dash + 3)).trim(),
    state: (state ?? bareState).trim()
  }
}

/**
 * Reads "Band: …", "Date: …", "Venue: …", "Location: City, ST", "City …" and
 * "State …" lines.
 *
 * @param lines - The header's lines.
 * @returns What they say.
 */
function readLabelled(lines: string[]): Omit<TextSetlist, 'tracks'> {
  const details: Omit<TextSetlist, 'tracks'> = {}
  for (const line of lines) {
    const m = LABELLED.exec(line)
    if (!m) continue
    const [, label, value] = m
    const key = label.toLowerCase()
    if ((key === 'band' || key === 'artist') && !details.artist) details.artist = value.trim()
    else if (key === 'date' && !details.date) details.date = findDate(value)?.date
    else if (key === 'venue' && !details.venue) details.venue = value.trim()
    else if (key === 'city' && !details.city) details.city = value.trim()
    else if (key === 'state' && !details.state) details.state = value.trim()
    else if (key === 'location' && !details.city) {
      const place = readPlace(value)
      if (place) Object.assign(details, { city: place.city, state: place.state })
      else details.city = value.trim()
    }
  }
  for (const key of Object.keys(details) as (keyof typeof details)[]) {
    if (!details[key]) delete details[key]
  }
  return details
}

/**
 * Reads the show's details from the lines before the track list. Labelled
 * lines ("Venue: …") win; otherwise the date line is found, the artist is
 * before it (on the line before, or earlier on the same line), and the venue
 * and "City, ST" follow it (or, failing that, come just before it).
 *
 * @param header - The lines before the first track.
 * @returns What could be read.
 */
function readHeader(header: string[]): Omit<TextSetlist, 'tracks'> {
  const lines = header.map((l) => l.trim()).filter(Boolean)
  const labelled = readLabelled(lines)
  const at = lines.findIndex((l) => findDate(l) && !/release|seeded|transferred|created/i.test(l))
  if (at < 0) return labelled
  const found = findDate(lines[at])!
  const details: Omit<TextSetlist, 'tracks'> = { date: found.date }

  // The artist: before the date on its line ("Grateful Dead - May 19, 1966"), or the line before.
  // A weekday before the date ("Thursday, December 28, 1978") isn't the artist.
  const before = lines[at]
    .slice(0, found.at)
    .replace(/\b(mon|tues|wednes|thurs|fri|satur|sun)day\b/i, '')
    .replace(/[\s,–—-]+$/, '')
    .trim()
  const artistLine = before || (at > 0 ? lines[at - 1] : '')
  if (
    artistLine &&
    !NOT_DETAILS.test(artistLine) &&
    !/\d/.test(artistLine) &&
    !readPlace(artistLine)
  ) {
    details.artist = artistLine.replace(/^the\s+(?=grateful dead\b)/i, '')
  }

  // Venue and place: the next few lines, up to the first that isn't a detail…
  const after: string[] = []
  const rest = lines[at]
    .slice(found.at)
    .replace(/^.*?\d{4}\b|^\S+/, '')
    .replace(/^[\s,–—-]+/, '')
    .trim()
  if (rest && !NOT_DETAILS.test(rest)) after.push(rest)
  for (const line of lines.slice(at + 1, at + 4)) {
    if (NOT_DETAILS.test(line) || findDate(line) || line.length > 70) break
    after.push(line.replace(/,\s*$/, ''))
  }
  // …or else the lines just before the date ("Fillmore East / New York, New York / January 3, 1970").
  const earlier = lines.slice(Math.max(0, at - 3), at).filter((l) => !NOT_DETAILS.test(l))
  for (const nearby of [after, earlier]) {
    const i = nearby.findIndex((l) => readPlace(l))
    if (i < 0) continue
    const place = readPlace(nearby[i])!
    const venue = place.venue ?? (i > 0 && nearby[i - 1] !== artistLine ? nearby[i - 1] : undefined)
    Object.assign(details, { city: place.city, state: place.state }, venue ? { venue } : {})
    break
  }
  return { ...details, ...labelled }
}

/**
 * Reads a setlist text file.
 *
 * @param text - The file's text.
 * @returns The tracks (empty if it lists none) and what the header says about the show.
 */
export function parseSetlistText(text: string): TextSetlist {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)
  const { tracks, first } = readTracks(lines)
  return { tracks, ...readHeader(first < 0 ? lines.slice(0, 30) : lines.slice(0, first)) }
}
