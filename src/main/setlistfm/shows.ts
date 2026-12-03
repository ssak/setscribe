// A band's years and shows, and opening a show for tagging.

import { buildAlbumTitle } from '../../shared/album-title'
import { bestDate } from '../../shared/dates'
import type { LookupResult, ShowQuery, ShowSummary, YearRange } from '../../shared/types'
import type { Setlist, Setlists } from './api-types'
import type { SetlistCache } from './cache'
import type { SetlistClient } from './client'
import { byDate, toApiDate, toShowInfo, toShowSummary, toTracks } from './convert'
import type { Priority } from './pacing'

/**
 * Gets one page of a band's shows in a year, from the cache when possible.
 *
 * @param client - The setlist.fm client.
 * @param cache - The session cache.
 * @param mbid - The band's MusicBrainz id.
 * @param year - The year.
 * @param pageNumber - Page number, from 1.
 * @param priority - Request priority if it has to be fetched.
 * @returns The page, or null if setlist.fm has none.
 */
async function yearPage(
  client: SetlistClient,
  cache: SetlistCache,
  mbid: string,
  year: number,
  pageNumber: number,
  priority: Priority
): Promise<Setlists | null> {
  const cached = cache.yearPage(mbid, year, pageNumber)
  if (cached) return cached
  const page = await client.get<Setlists>(
    '/search/setlists',
    { artistMbid: mbid, year, p: pageNumber },
    priority
  )
  if (page) cache.setYearPage(mbid, year, pageNumber, page)
  return page
}

/**
 * Finds the first and last years a band has shows, from the newest and oldest
 * pages of its setlists (two requests; one if it all fits on one page).
 *
 * @param client - The setlist.fm client.
 * @param cache - The session cache.
 * @param mbid - The band's MusicBrainz id.
 * @returns The first and last years, or null if the band has no setlists with readable dates.
 * @throws If a request fails.
 */
export async function getYearRange(
  client: SetlistClient,
  cache: SetlistCache,
  mbid: string
): Promise<YearRange | null> {
  const path = `/artist/${encodeURIComponent(mbid)}/setlists`
  const newest = cache.remember(await client.get<Setlists>(path, { p: 1 }))
  if (!newest || newest.setlist.length === 0) return null
  const lastPage = Math.ceil(newest.total / newest.itemsPerPage)
  const oldest =
    lastPage > 1 ? cache.remember(await client.get<Setlists>(path, { p: lastPage })) : newest
  const years = [...newest.setlist, ...(oldest?.setlist ?? [])]
    .map((setlist) => Number(bestDate(setlist.eventDate).slice(0, 4)))
    .filter((year) => Number.isInteger(year) && year > 0)
  if (years.length === 0) return null
  return { first: Math.min(...years), last: Math.max(...years) }
}

/**
 * Counts a band's shows in a year with one low-priority request. The page
 * fetched is cached, so listing that year later costs one request less.
 *
 * @param client - The setlist.fm client.
 * @param cache - The session cache.
 * @param mbid - The band's MusicBrainz id.
 * @param year - The year.
 * @returns The number of shows (0 if none).
 * @throws If the request fails.
 */
export async function countYearShows(
  client: SetlistClient,
  cache: SetlistCache,
  mbid: string,
  year: number
): Promise<number> {
  const page = await yearPage(client, cache, mbid, year, 1, 'low')
  return page?.total ?? 0
}

/**
 * Lists a band's shows on a date, in a year, or in a year and month. Year
 * searches fetch every page (reusing cached pages) and filter to the month.
 *
 * @param client - The setlist.fm client.
 * @param cache - The session cache.
 * @param mbid - The band's MusicBrainz id.
 * @param query - `{ date: 'yyyy-mm-dd' }`, or `{ year, month? }`.
 * @returns Matching shows, oldest first (empty if none).
 * @throws If the date isn't a real date, or a request fails.
 */
export async function listShows(
  client: SetlistClient,
  cache: SetlistCache,
  mbid: string,
  query: ShowQuery
): Promise<ShowSummary[]> {
  if ('date' in query) {
    const result = cache.remember(
      await client.get<Setlists>('/search/setlists', {
        artistMbid: mbid,
        date: toApiDate(query.date)
      })
    )
    return byDate((result?.setlist ?? []).map((setlist) => toShowSummary(setlist)))
  }
  const { year, month } = query
  const firstPage = await yearPage(client, cache, mbid, year, 1, 'high')
  const events = [...(firstPage?.setlist ?? [])]
  const pageCount = firstPage ? Math.ceil(firstPage.total / firstPage.itemsPerPage) : 0
  for (let pageNumber = 2; pageNumber <= pageCount; pageNumber++) {
    const page = await yearPage(client, cache, mbid, year, pageNumber, 'high')
    events.push(...(page?.setlist ?? []))
  }
  const datePrefix = month ? `${year}-${String(month).padStart(2, '0')}-` : `${year}-`
  return byDate(
    events
      .map((setlist) => toShowSummary(setlist))
      .filter((show) => show.date.startsWith(datePrefix))
  )
}

/**
 * Gets a show's details and songs, ready for tagging: from the cache when it
 * was listed, otherwise by id.
 *
 * @param client - The setlist.fm client.
 * @param cache - The session cache.
 * @param id - The setlist.fm setlist id.
 * @param fallbackArtist - Artist name to use if the setlist doesn't say.
 * @returns The show, its tracks, a suggested album title, and any reasons that title doesn't fit the format.
 * @throws If the setlist no longer exists or has no songs.
 */
export async function openShow(
  client: SetlistClient,
  cache: SetlistCache,
  id: string,
  fallbackArtist = ''
): Promise<LookupResult> {
  const found =
    cache.setlist(id) ?? (await client.get<Setlist>(`/setlist/${encodeURIComponent(id)}`))
  if (!found) throw new Error('setlist.fm no longer has that setlist.')
  cache.rememberSetlist(found)
  const tracks = toTracks(found)
  if (tracks.length === 0) {
    throw new Error('setlist.fm has this show but no songs listed for it yet.')
  }
  const show = toShowInfo(found, fallbackArtist)
  const { title, issues } = buildAlbumTitle(show)
  return { show, tracks, suggestedTitle: title, titleIssues: issues }
}
