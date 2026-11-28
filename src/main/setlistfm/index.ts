// setlist.fm: finding bands, their years and shows, and opening a show.
//
//   client.ts    HTTP: API key, pacing (pacing.ts), timeout, retries, errors
//   cache.ts     everything fetched, kept for the session
//   artists.ts   band search
//   shows.ts     years, show lists, opening a show
//   convert.ts   setlist.fm data → the app's shows, tracks and dates
//
// Runs in the main process so the API key never reaches the page.

import type {
  ArtistSearch,
  LookupResult,
  ShowQuery,
  ShowSummary,
  YearRange
} from '../../shared/types'
import { findArtists } from './artists'
import { SetlistCache } from './cache'
import { SetlistClient } from './client'
import { countYearShows, getYearRange, listShows, openShow } from './shows'

export { SetlistClient, type ClientOptions } from './client'
export { SetlistCache } from './cache'

/** Everything the app asks setlist.fm, with one client and one cache. */
export class SetlistService {
  /**
   * @param client - How to talk to setlist.fm (default: a client using the environment's API key).
   * @param cache - Where to keep what's fetched (default: a fresh cache).
   */
  constructor(
    private readonly client: SetlistClient = new SetlistClient(),
    private readonly cache: SetlistCache = new SetlistCache()
  ) {}

  /**
   * Finds bands matching a name (see {@link findArtists}).
   *
   * @param name - What the user typed.
   * @param page - Results page (1 for a new search).
   * @returns `exact`, or `candidates` and maybe `nextPage`.
   */
  findArtists(name: string, page = 1): Promise<ArtistSearch> {
    return findArtists(this.client, name, page)
  }

  /**
   * Finds the first and last years a band has shows.
   *
   * @param mbid - The band's MusicBrainz id.
   * @returns The years, or null if none.
   */
  yearRange(mbid: string): Promise<YearRange | null> {
    return getYearRange(this.client, this.cache, mbid)
  }

  /**
   * Counts a band's shows in a year (low priority, cached).
   *
   * @param mbid - The band's MusicBrainz id.
   * @param year - The year.
   * @returns The number of shows.
   */
  countYear(mbid: string, year: number): Promise<number> {
    return countYearShows(this.client, this.cache, mbid, year)
  }

  /**
   * Lists a band's shows on a date, or in a year (and month).
   *
   * @param mbid - The band's MusicBrainz id.
   * @param query - The date, or year and optional month.
   * @returns Matching shows, oldest first.
   */
  shows(mbid: string, query: ShowQuery): Promise<ShowSummary[]> {
    return listShows(this.client, this.cache, mbid, query)
  }

  /**
   * Opens a show for tagging.
   *
   * @param id - setlist.fm's setlist id.
   * @param fallbackArtist - Artist name to use if the setlist doesn't say.
   * @returns The show, its tracks and a suggested album title.
   */
  open(id: string, fallbackArtist = ''): Promise<LookupResult> {
    return openShow(this.client, this.cache, id, fallbackArtist)
  }
}
