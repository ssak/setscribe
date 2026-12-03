// etreedb.org data → the app's shows and tracks.
//
// etree keeps dates as "mm/dd/yy" with the year beside them, and each set as
// text: one song per line (often with HTML entities, "Saint Stephen &gt;"),
// or songs separated by commas ("Mike's Song > Weekapaug Groove, Ya Mar").

import { dateFromParts } from '../../shared/dates'
import type { ShowInfo, ShowSummary, Track } from '../../shared/types'

/** A performance as the queries ask for it. */
export interface EtreePerformance {
  id: number
  date: string
  year: number
  venue?: string | null
  city?: string | null
  state?: string | null
  set1?: string | null
  set2?: string | null
  set3?: string | null
  artist?: { name: string } | null
}

/** The performance fields every query asks for. */
export const PERFORMANCE_FIELDS = 'id date year venue city state set1 set2 set3 artist { name }'

/** The named HTML entities seen in etree's text, and the characters they stand for. */
const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
}

/**
 * Turns HTML entities into the characters they stand for.
 *
 * @param text - e.g. "Lazy Lightning &gt;".
 * @returns e.g. "Lazy Lightning >".
 */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code =
        name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
      return String.fromCodePoint(code)
    }
    return ENTITIES[name.toLowerCase()] ?? whole
  })
}

/**
 * Reads an etree date.
 *
 * @param date - "mm/dd/yy" ("??" where unknown).
 * @param year - The performance's year.
 * @returns yyyy-mm-dd, or just the year if the day isn't known.
 */
export function etreeDate(date: string, year: number): string {
  const monthDay = /^(\d{1,2})\/(\d{1,2})\/\d{2,4}$/.exec(date.trim())
  if (!monthDay) return String(year)
  const [, month, day] = monthDay
  return dateFromParts(String(year), Number(month), Number(day)) ?? String(year)
}

/**
 * Writes a date as etree keeps it.
 *
 * @param iso - yyyy-mm-dd.
 * @returns The "mm/dd/yy" date and the year.
 */
export function toEtreeDate(iso: string): { date: string; year: number } {
  const [year, month, day] = iso.split('-')
  return { date: `${month}/${day}/${year.slice(2)}`, year: Number(year) }
}

/**
 * Splits one set's text into song titles.
 *
 * @param text - The set, one song per line or separated by commas, with ">" between songs played into each other.
 * @returns The titles, without "E:" (encore) labels or note marks.
 */
export function splitSet(text: string | null | undefined): string[] {
  const decoded = decodeEntities(text ?? '')
  const lines = decoded.split(/\r?\n/).filter((line) => line.trim())
  // One song per line; a single line lists them separated by commas.
  const items = lines.length > 1 ? lines : decoded.split(',')
  return (
    items
      .flatMap((item) => item.split(/-?>/))
      .map((title) =>
        title
          .trim()
          .replace(/^(?:e\d*|encore)\s*:\s*/i, '')
          .replace(/[\s*#^%@$]+$/, '')
          .trim()
      )
      // Drop empty items and headings such as "Set 2:" or "Encore".
      .filter((title) => title && !/^(?:set\s*\w+|encore)\s*:?$/i.test(title))
  )
}

/**
 * The songs of a performance, numbered in order, each set on its own disc.
 *
 * @param performance - The performance.
 * @returns The tracks; empty if no set list is known.
 */
export function toTracks(performance: EtreePerformance): Track[] {
  const sets = [performance.set1, performance.set2, performance.set3]
    .map(splitSet)
    .filter((titles) => titles.length > 0)
  const tracks: Track[] = []
  sets.forEach((titles, setIndex) => {
    for (const title of titles) {
      tracks.push({ title, track: tracks.length + 1, disc: setIndex + 1 })
    }
  })
  return tracks
}

/**
 * The show's details.
 *
 * @param performance - The performance.
 * @param fallbackArtist - The band's name, if the performance doesn't say.
 * @returns The artist, date, venue and place.
 */
export function toShowInfo(performance: EtreePerformance, fallbackArtist = ''): ShowInfo {
  const state = decodeEntities(performance.state ?? '').trim()
  return {
    artist: performance.artist?.name ?? fallbackArtist,
    date: etreeDate(performance.date, performance.year),
    venue: decodeEntities(performance.venue ?? '').trim(),
    city: decodeEntities(performance.city ?? '').trim(),
    ...(state ? { state } : {})
  }
}

/**
 * A performance as a row in a list of shows.
 *
 * @param performance - The performance.
 * @returns Its summary, with the id "etree-<performance id>".
 */
export function toShowSummary(performance: EtreePerformance): ShowSummary {
  return {
    id: `etree-${performance.id}`,
    source: 'etree',
    ...toShowInfo(performance),
    songCount: toTracks(performance).length
  }
}
