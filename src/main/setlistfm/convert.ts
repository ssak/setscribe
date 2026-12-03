// Converting setlist.fm data into the app's shows, tracks and dates.

import { bestDate, toIsoDate } from '../../shared/dates'
import type { ShowInfo, ShowSummary, Track } from '../../shared/types'
import type { Setlist } from './api-types'

/**
 * Converts a date to setlist.fm's format.
 *
 * @param isoDate - "yyyy-mm-dd".
 * @returns "dd-MM-yyyy".
 * @throws If the text isn't yyyy-mm-dd or isn't a real date.
 */
export function toApiDate(isoDate: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  if (!parts) throw new Error(`Date must look like yyyy-mm-dd, got: ${isoDate}`)
  const [, year, month, day] = parts
  const apiDate = `${day}-${month}-${year}`
  // toIsoDate reads setlist.fm's format back, and rejects dates that don't exist.
  if (!toIsoDate(apiDate)) throw new Error(`Not a real date: ${isoDate}`)
  return apiDate
}

/**
 * Numbers a setlist's songs as album tracks: track numbers run continuously
 * across sets; each non-encore set starts a new disc, and encores stay on the
 * previous set's disc (a setlist that opens with an encore still starts on disc 1).
 *
 * @param event - A setlist from setlist.fm (either `sets.set` or `set` shape).
 * @returns Tracks in order, with title, track and disc numbers.
 */
export function toTracks(event: Setlist): Track[] {
  const sets = event.sets?.set ?? event.set ?? []
  const tracks: Track[] = []
  let disc = 0
  for (const set of sets) {
    if (set.encore == null || disc === 0) disc += 1
    for (const song of set.song ?? []) {
      tracks.push({ title: song.name, track: tracks.length + 1, disc })
    }
  }
  return tracks
}

/**
 * Extracts the details an album title is built from.
 *
 * @param event - A setlist from setlist.fm.
 * @param fallbackArtist - Artist name to use if the setlist doesn't say.
 * @returns Artist, date (yyyy-mm-dd, or as much as can be read), venue, city, state (code preferred) and country.
 */
export function toShowInfo(event: Setlist, fallbackArtist: string): ShowInfo {
  const city = event.venue?.city
  return {
    artist: event.artist?.name || fallbackArtist,
    date: bestDate(event.eventDate),
    venue: event.venue?.name ?? '',
    city: city?.name ?? '',
    state: city?.stateCode || city?.state || undefined,
    country: city?.country?.name || undefined
  }
}

/**
 * Summarises a setlist for a list of shows.
 *
 * @param event - A setlist from setlist.fm.
 * @param fallbackArtist - Artist name to use if the setlist doesn't say.
 * @returns Its id, yyyy-mm-dd date, artist, venue, place, tour and number of songs.
 */
export function toShowSummary(event: Setlist, fallbackArtist = ''): ShowSummary {
  const info = toShowInfo(event, fallbackArtist)
  return {
    id: event.id,
    date: info.date,
    artist: info.artist,
    venue: info.venue,
    city: info.city,
    ...(info.state ? { state: info.state } : {}),
    ...(info.country ? { country: info.country } : {}),
    ...(event.tour?.name ? { tour: event.tour.name } : {}),
    songCount: toTracks(event).length
  }
}

/**
 * Sorts shows oldest first. setlist.fm lists newest first, so the list is
 * reversed before the (stable) sort, which keeps two shows on the same day
 * in the order they were played.
 *
 * @param shows - Shows in setlist.fm's order.
 * @returns A new array, oldest first.
 */
export function byDate(shows: ShowSummary[]): ShowSummary[] {
  return [...shows].reverse().sort((a, b) => a.date.localeCompare(b.date))
}
