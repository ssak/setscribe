// TypeScript port of setlist.py: look up a show on setlist.fm and turn it
// into album/track info for the text and FLAC exports.
//
// Runs in the main process so the API key never reaches the renderer.
// API docs: https://api.setlist.fm/docs/1.0/index.html

import { net } from 'electron'
import { bestDate, buildAlbumTitle } from '../shared/setlist-types'
import type {
  ArtistMatch,
  ArtistSearch,
  LookupResult,
  ShowInfo,
  ShowQuery,
  ShowSummary,
  Track
} from '../shared/setlist-types'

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
  tour?: { name: string }
  info?: string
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
  disambiguation?: string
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

/** How long to wait for setlist.fm before giving up. */
export const REQUEST_TIMEOUT_MS = 15_000

/** Plain-language explanations for the HTTP errors people actually hit. */
function httpError(status: number, statusText: string, path: string): Error {
  const detail = `(${status} ${statusText}, ${path})`
  if (status === 401 || status === 403) {
    return new Error(
      `setlist.fm rejected the API key. Check SETLISTFM_API_KEY is set to a valid key. ${detail}`
    )
  }
  if (status === 429) {
    return new Error(
      `setlist.fm is limiting how often it can be asked. Wait a minute and try again. ${detail}`
    )
  }
  if (status >= 500) {
    return new Error(`setlist.fm is having problems right now. Try again later. ${detail}`)
  }
  return new Error(`setlist.fm request failed ${detail}`)
}

// ---------------------------------------------------------------------------
// Pacing: setlist.fm allows about 2 requests a second. Requests wait their
// turn; ones the user is waiting on ('high') go before background ones
// ('low', e.g. counting each year's shows).
// ---------------------------------------------------------------------------

export type Priority = 'high' | 'low'

/** Minimum time between requests. Exported so tests can set it to 0. */
export const pacing = { gapMs: 550, retryAfterMs: 2_000 }

const waiting: Record<Priority, (() => void)[]> = { high: [], low: [] }
let pumping = false
let lastStart = 0

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function takeTurn(priority: Priority): Promise<void> {
  return new Promise((resolve) => {
    waiting[priority].push(resolve)
    void pump()
  })
}

async function pump(): Promise<void> {
  if (pumping) return
  pumping = true
  try {
    while (waiting.high.length > 0 || waiting.low.length > 0) {
      const wait = lastStart + pacing.gapMs - Date.now()
      if (wait > 0) await sleep(wait)
      const next = waiting.high.shift() ?? waiting.low.shift()!
      lastStart = Date.now()
      next()
    }
  } finally {
    pumping = false
  }
}

/**
 * GET a setlist.fm endpoint. setlist.fm answers searches that match nothing
 * with 404, so that case returns null instead of throwing.
 *
 * Uses Electron's net.fetch (Chromium's network stack), which falls back
 * between IPv6 and IPv4 and honours the system's proxy settings; Node's
 * built-in fetch can fail outright on machines with broken IPv6.
 */
async function get<T>(
  path: string,
  params: Record<string, string | number | undefined>,
  priority: Priority = 'high',
  retried = false
): Promise<T | null> {
  const url = new URL(API_BASE + path)
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) url.searchParams.set(k, String(v))
  }
  const headers = {
    'x-api-key': apiKey(),
    Accept: 'application/json',
    // Chromium would otherwise send the system locale (e.g. "en-US"), which
    // setlist.fm rejects with 406; it only accepts its own few languages.
    'Accept-Language': 'en'
  }

  await takeTurn(priority)
  let res: Response
  try {
    res = await net.fetch(url.toString(), {
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
  } catch (err) {
    const e = err as Error
    if (e.name === 'TimeoutError' || e.name === 'AbortError') {
      throw new Error(
        `setlist.fm didn’t answer within ${REQUEST_TIMEOUT_MS / 1000} seconds. Check your internet connection and try again.`
      )
    }
    throw new Error(
      `Couldn’t reach setlist.fm. Check your internet connection and try again. (${e.message})`
    )
  }

  if (res.status === 404) return null
  if (res.status === 429 && !retried) {
    // Asked to slow down: wait, then try once more.
    const after = Number(res.headers.get('retry-after'))
    await sleep(Number.isFinite(after) && after > 0 ? after * 1000 : pacing.retryAfterMs)
    return get<T>(path, params, priority, true)
  }
  if (!res.ok) throw httpError(res.status, res.statusText, url.pathname)
  try {
    return (await res.json()) as T
  } catch {
    throw new Error(`setlist.fm sent a reply that couldn’t be read (${url.pathname}).`)
  }
}

/** yyyy-mm-dd → dd-MM-yyyy (what setlist.fm expects). */
function toApiDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  if (!m) throw new Error(`Date must look like yyyy-mm-dd, got: ${isoDate}`)
  const [, y, mo, d] = m
  const check = new Date(Date.UTC(+y, +mo - 1, +d))
  if (check.getUTCMonth() !== +mo - 1 || check.getUTCDate() !== +d) {
    throw new Error(`Not a real date: ${isoDate}`)
  }
  return `${d}-${mo}-${y}`
}

// ---------------------------------------------------------------------------
// Input checks (these values come from the page over IPC)
// ---------------------------------------------------------------------------

function checkMbid(mbid: unknown): string {
  if (typeof mbid !== 'string' || !/^[0-9a-f-]{36}$/i.test(mbid)) {
    throw new Error('That isn’t a valid setlist.fm artist id.')
  }
  return mbid
}

function checkYear(year: unknown): number {
  if (!Number.isInteger(year) || (year as number) < 1000 || (year as number) > 9999) {
    throw new Error(`"${String(year)}" isn’t a valid year.`)
  }
  return year as number
}

// ---------------------------------------------------------------------------
// Cache: everything fetched is kept for the session, so browsing back and
// forth and opening a listed show cost no extra requests.
// ---------------------------------------------------------------------------

const setlistsById = new Map<string, Setlist>()
/** `${mbid}|${year}` → setlist.fm's pages of that year's shows. */
const yearPages = new Map<string, Map<number, Setlists>>()

/** Forget everything cached (for tests). */
export function clearCache(): void {
  setlistsById.clear()
  yearPages.clear()
}

function remember(page: Setlists | null): Setlists | null {
  for (const s of page?.setlist ?? []) setlistsById.set(s.id, s)
  return page
}

async function yearPage(
  mbid: string,
  year: number,
  p: number,
  priority: Priority
): Promise<Setlists | null> {
  const key = `${mbid}|${year}`
  const pages = yearPages.get(key) ?? new Map<number, Setlists>()
  yearPages.set(key, pages)
  const cached = pages.get(p)
  if (cached) return cached
  const page = remember(
    await get<Setlists>('/search/setlists', { artistMbid: mbid, year, p }, priority)
  )
  if (page) pages.set(p, page)
  return page
}

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

const normalizeName = (name: string): string =>
  name
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/**
 * Find bands matching what was typed. If exactly one band's name matches it
 * exactly (ignoring case, punctuation and a leading "The") and setlist.fm
 * ranks that band first, it's `exact`; otherwise the user chooses from
 * `candidates`, exact name matches first.
 */
export async function findArtists(name: string, page = 1): Promise<ArtistSearch> {
  const query = String(name ?? '').trim()
  if (!query) throw new Error('Enter a band name.')
  if (!Number.isInteger(page) || page < 1) throw new Error('Invalid page.')
  if (page === 1 && normalizeName(query) === 'grateful dead') {
    return { exact: { mbid: GRATEFUL_DEAD_MBID, name: 'Grateful Dead' }, candidates: [] }
  }
  const fetchPage = async (p: number): Promise<{ found: ArtistMatch[]; more: boolean }> => {
    const result = await get<Artists>('/search/artists', {
      artistName: query,
      sort: 'relevance',
      p
    })
    const found = (result?.artist ?? []).map((a) => ({
      mbid: a.mbid,
      name: a.name,
      ...(a.disambiguation ? { disambiguation: a.disambiguation } : {})
    }))
    const more = !!result && result.page * result.itemsPerPage < result.total
    return { found, more }
  }
  const isExact = (a: ArtistMatch): boolean => normalizeName(a.name) === normalizeName(query)

  let { found, more } = await fetchPage(page)
  let nextPage = page + 1
  // setlist.fm's relevance order can push the obvious band down ("the band"
  // finds The Band on page 2), so look one page further for an exact name.
  if (page === 1 && more && !found.some(isExact)) {
    const second = await fetchPage(2)
    found = [...found, ...second.found]
    more = second.more
    nextPage = 3
  }
  if (page === 1 && found.length === 0) {
    throw new Error(`No band found on setlist.fm matching "${query}".`)
  }
  const exact = found.filter(isExact)
  // Only take an exact name match on trust when setlist.fm also ranks it
  // first: "grateful" exactly matches a tribute band called "Grateful", but
  // the user is far more likely to want something else from the list.
  if (page === 1 && exact.length === 1 && found[0] === exact[0]) {
    return { exact: exact[0], candidates: [] }
  }
  return {
    candidates: [...exact, ...found.filter((a) => !exact.includes(a))],
    ...(more ? { nextPage } : {})
  }
}

/** First and last year with shows, from the newest and oldest pages of the band's setlists. */
export async function getYearRange(mbid: string): Promise<{ first: number; last: number } | null> {
  const path = `/artist/${encodeURIComponent(checkMbid(mbid))}/setlists`
  const newest = remember(await get<Setlists>(path, { p: 1 }))
  if (!newest || newest.setlist.length === 0) return null
  const lastPage = Math.ceil(newest.total / newest.itemsPerPage)
  const oldest = lastPage > 1 ? remember(await get<Setlists>(path, { p: lastPage })) : newest
  const years = [...newest.setlist, ...(oldest?.setlist ?? [])]
    .map((s) => Number(bestDate(s.eventDate).slice(0, 4)))
    .filter((y) => Number.isInteger(y) && y > 0)
  if (years.length === 0) return null
  return { first: Math.min(...years), last: Math.max(...years) }
}

/** How many shows the band has in a year (one background request, cached). */
export async function countYearShows(mbid: string, year: number): Promise<number> {
  const page = await yearPage(checkMbid(mbid), checkYear(year), 1, 'low')
  return page?.total ?? 0
}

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

/** Oldest first; shows on the same day keep setlist.fm's order reversed (earlier show first). */
function byDate(shows: ShowSummary[]): ShowSummary[] {
  return [...shows].reverse().sort((a, b) => a.date.localeCompare(b.date))
}

/** The band's shows on a date, in a year, or in a year and month; oldest first. */
export async function listShows(mbid: string, query: ShowQuery): Promise<ShowSummary[]> {
  checkMbid(mbid)
  if (query && 'date' in query) {
    const result = remember(
      await get<Setlists>('/search/setlists', { artistMbid: mbid, date: toApiDate(query.date) })
    )
    return byDate((result?.setlist ?? []).map((s) => toShowSummary(s)))
  }
  const year = checkYear(query?.year)
  const month = query.month
  if (month !== undefined && (!Number.isInteger(month) || month < 1 || month > 12)) {
    throw new Error(`"${month}" isn’t a valid month.`)
  }
  const first = await yearPage(mbid, year, 1, 'high')
  const events = [...(first?.setlist ?? [])]
  const pages = first ? Math.ceil(first.total / first.itemsPerPage) : 0
  for (let p = 2; p <= pages; p++) {
    events.push(...((await yearPage(mbid, year, p, 'high'))?.setlist ?? []))
  }
  const shows = events.map((s) => toShowSummary(s))
  const prefix = month ? `${year}-${String(month).padStart(2, '0')}-` : `${year}-`
  return byDate(shows.filter((s) => s.date.startsWith(prefix)))
}

/** A show's details and songs, ready for tagging (from the cache when it was listed). */
export async function openShow(id: string, fallbackArtist = ''): Promise<LookupResult> {
  if (typeof id !== 'string' || !/^[0-9a-z]+$/i.test(id)) {
    throw new Error('That isn’t a valid setlist.fm setlist id.')
  }
  const found = setlistsById.get(id) ?? (await get<Setlist>(`/setlist/${id}`, {}))
  if (!found) throw new Error('setlist.fm no longer has that setlist.')
  setlistsById.set(id, found)
  const tracks = toTracks(found)
  if (tracks.length === 0) {
    throw new Error('setlist.fm has this show but no songs listed for it yet.')
  }
  const show = toShowInfo(found, fallbackArtist)
  const { title, issues } = buildAlbumTitle(show)
  return { show, tracks, suggestedTitle: title, titleIssues: issues }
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
