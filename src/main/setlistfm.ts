// TypeScript port of setlist.py: look up a show on setlist.fm and turn it
// into album/track info for the text and FLAC exports.
//
// Runs in the main process so the API key never reaches the renderer.
// API docs: https://api.setlist.fm/docs/1.0/index.html

import { bestDate, buildAlbumTitle } from '../shared/setlist-types'
import type { LookupResult, SetlistQuery, ShowInfo, Track } from '../shared/setlist-types'

const API_BASE = 'https://api.setlist.fm/rest/1.0'

/** Grateful Dead's MusicBrainz ID, used to skip the artist search for the default band. */
export const GRATEFUL_DEAD_MBID = '6faa7ca7-0d99-4a5e-bfa6-1fd5037520c6'

// ---------------------------------------------------------------------------
// setlist.fm response shapes (only the fields this module uses)
// ---------------------------------------------------------------------------

export interface Song {
  name: string
}

export interface SetlistSet {
  name?: string
  /** Present (1, 2, …) only on encore sets. */
  encore?: number
  song: Song[]
}

export interface Setlist {
  id: string
  /** dd-MM-yyyy, as returned by setlist.fm. */
  eventDate: string
  artist?: { mbid: string; name: string }
  venue?: {
    name?: string
    city?: {
      name?: string
      state?: string
      stateCode?: string
      country?: { code: string; name: string }
    }
  }
  /** Songs grouped by set. The docs list this as `set`; live JSON has used `sets.set`, so both are read. */
  sets?: { set?: SetlistSet[] }
  set?: SetlistSet[]
}

export interface Setlists {
  type: string
  itemsPerPage: number
  page: number
  total: number
  setlist: Setlist[]
}

export interface Artist {
  mbid: string
  name: string
  sortName?: string
}

interface Artists {
  itemsPerPage: number
  page: number
  total: number
  artist: Artist[]
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

function apiKey(): string {
  const key = process.env['SETLISTFM_API_KEY']
  if (!key) {
    throw new Error('Set the SETLISTFM_API_KEY environment variable to your setlist.fm API key.')
  }
  return key
}

/**
 * GET a setlist.fm endpoint. setlist.fm answers searches that match nothing
 * with 404, so that case returns null instead of throwing.
 */
async function get<T>(
  path: string,
  params: Record<string, string | number | undefined>
): Promise<T | null> {
  const url = new URL(API_BASE + path)
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) url.searchParams.set(k, String(v))
  }
  const res = await fetch(url, {
    headers: { 'x-api-key': apiKey(), Accept: 'application/json' }
  })
  if (res.status === 404) return null
  if (!res.ok) {
    throw new Error(`setlist.fm request failed: ${res.status} ${res.statusText} (${url.pathname})`)
  }
  return (await res.json()) as T
}

/** YYYY-MM-DD (what the CLI accepted) → dd-MM-yyyy (what setlist.fm expects). */
function toApiDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  if (!m) throw new Error(`Date must look like YYYY-MM-DD, got: ${isoDate}`)
  const [, y, mo, d] = m
  const check = new Date(Date.UTC(+y, +mo - 1, +d))
  if (check.getUTCMonth() !== +mo - 1 || check.getUTCDate() !== +d) {
    throw new Error(`Not a real date: ${isoDate}`)
  }
  return `${d}-${mo}-${y}`
}

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

/** Fetch every setlist for an artist, paging through the full result set. */
export async function getAllSetlists(mbid: string): Promise<Setlists[]> {
  const first = await get<Setlists>(`/artist/${encodeURIComponent(mbid)}/setlists`, { p: 1 })
  if (!first) return []
  const pages = [first]
  const totalPages = Math.ceil(first.total / first.itemsPerPage)
  for (let p = 2; p <= totalPages; p++) {
    const page = await get<Setlists>(`/artist/${encodeURIComponent(mbid)}/setlists`, { p })
    if (page) pages.push(page)
  }
  return pages
}

/** Look up the setlist(s) an artist played on a given date (YYYY-MM-DD). */
export async function getSetlistByDate(mbid: string, date?: string): Promise<Setlists | null> {
  return get<Setlists>('/search/setlists', {
    artistMbid: mbid,
    date: date ? toApiDate(date) : undefined
  })
}

/** Resolve an artist name to a MusicBrainz ID using setlist.fm's best-matching search result. */
export async function getArtistMbid(name: string): Promise<string> {
  const artists = await get<Artists>('/search/artists', { artistName: name, sort: 'relevance' })
  const best = artists?.artist[0]
  if (!best) throw new Error(`No artist found on setlist.fm for "${name}"`)
  return best.mbid
}

// ---------------------------------------------------------------------------
// Converting a setlist into album info
// ---------------------------------------------------------------------------

/**
 * Number the songs. Each non-encore set starts a new disk; encores stay on
 * the disk of the set before them (a setlist that opens with an encore-marked
 * set still starts on disk 1).
 */
export function toTracks(event: Setlist): Track[] {
  const sets = event.sets?.set ?? event.set ?? []
  const tracks: Track[] = []
  let track = 0
  let disk = 0
  for (const set of sets) {
    if (set.encore == null || disk === 0) disk += 1
    for (const song of set.song ?? []) {
      track += 1
      tracks.push({ title: song.name, track, disk })
    }
  }
  return tracks
}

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

/** What setlist.py's main block did: band + date in, show and songs out. */
export async function lookUpShow({
  band = 'Grateful Dead',
  date
}: SetlistQuery): Promise<LookupResult> {
  const mbid = band === 'Grateful Dead' ? GRATEFUL_DEAD_MBID : await getArtistMbid(band)
  const result = await getSetlistByDate(mbid, date || undefined)
  const event = result?.setlist[0]
  if (!event) {
    throw new Error(`No setlist found for ${band}${date ? ` on ${date}` : ''}`)
  }
  const tracks = toTracks(event)
  if (tracks.length === 0) {
    throw new Error(`setlist.fm has this show but no songs listed for it yet.`)
  }
  const show = toShowInfo(event, band)
  const { title, issues } = buildAlbumTitle(show)
  return { show, tracks, suggestedTitle: title, titleIssues: issues }
}
