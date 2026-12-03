// etreedb.org: finding bands, their years and shows, and opening a show — the
// same questions SetlistService answers, without an API key. Also finding the
// exact recording (a "source", whose id is its shnid).
//
//   client.ts    GraphQL over HTTP: timeout and errors
//   convert.ts   etree data → the app's shows, tracks and dates

import { buildAlbumTitle } from '../../shared/album-title'
import { parseSetlistText } from '../../shared/setlist-text'
import type {
  ArtistMatch,
  ArtistSearch,
  LookupResult,
  ShowQuery,
  ShowSummary,
  Track,
  YearRange
} from '../../shared/types'
import { EtreeClient } from './client'
import {
  PERFORMANCE_FIELDS,
  toEtreeDate,
  toShowInfo,
  toShowSummary,
  toTracks,
  type EtreePerformance
} from './convert'

export { EtreeClient, type EtreeClientOptions } from './client'

/** A GraphQL list, as etreedb.org returns it. */
interface Edges<T> {
  totalCount?: number
  edges: { node: T }[]
}

/** The most shows a list asks for at once (a band plays well under this many a year). */
const MAX_SHOWS = 1000

/** A source (one recording of a performance) as openSource asks for it. */
interface EtreeSource {
  id: number
  /** The taper's info file, as kept with the recording. */
  textdoc?: string | null
  performance?: EtreePerformance | null
}

/**
 * The tracks a recording's info file lists, numbered in order.
 *
 * @param textdoc - The info file's text.
 * @returns The tracks, on the discs the file names (disc 1 otherwise); empty if it lists none.
 */
export function tracksFromTextdoc(textdoc: string | null | undefined): Track[] {
  return parseSetlistText(textdoc ?? '').tracks.map((textTrack, index) => ({
    title: textTrack.title,
    track: index + 1,
    disc: textTrack.disc ?? 1
  }))
}

/** Looks up bands, shows and recordings on etreedb.org. */
export class EtreeService {
  /** Every performance fetched, kept for the session so opening a listed show costs nothing. */
  private readonly performances = new Map<number, EtreePerformance>()

  /**
   * @param client - The GraphQL client.
   */
  constructor(private readonly client: EtreeClient = new EtreeClient()) {}

  /**
   * Finds bands whose names contain what was typed.
   *
   * @param name - What the user typed.
   * @returns `exact` when one band has exactly that name (ignoring case), and the bands to choose from, exact names first.
   */
  async findArtists(name: string): Promise<ArtistSearch> {
    const data = await this.client.query<{ artists: Edges<{ id: number; name: string }> }>(
      `query ($name: String) {
        artists(filter: { name: { contains: $name } }, first: 50) { edges { node { id name } } }
      }`,
      { name: name.trim() }
    )
    const wanted = name.trim().toLowerCase()
    const all: ArtistMatch[] = data.artists.edges.map(({ node }) => ({
      mbid: String(node.id),
      name: node.name,
      source: 'etree'
    }))
    const exact = all.filter((artist) => artist.name.toLowerCase() === wanted)
    return {
      ...(exact.length === 1 ? { exact: exact[0] } : {}),
      candidates: [...exact, ...all.filter((artist) => !exact.includes(artist))]
    }
  }

  /**
   * Finds the first and last years a band has shows, skipping entries
   * whose date isn't known ("??/??/39").
   *
   * @param id - etree's artist id.
   * @returns The years, or null if the band has no dated shows.
   */
  async yearRange(id: string): Promise<YearRange | null> {
    const first = await this.datedEnd(id, 'ASC')
    const last = first === undefined ? undefined : await this.datedEnd(id, 'DESC')
    return first !== undefined && last !== undefined ? { first, last } : null
  }

  /**
   * Finds the earliest or latest year with a dated show. Undated entries are
   * kept under a placeholder year (e.g. "??/??/39" in 1939), sometimes dozens
   * of them, so a batch of only undated entries is stepped past: the next
   * batch starts after the last year seen. Gives up after five batches.
   *
   * @param id - etree's artist id.
   * @param order - ASC for the first year, DESC for the last.
   * @returns The year, or undefined if there's none.
   */
  private async datedEnd(id: string, order: 'ASC' | 'DESC'): Promise<number | undefined> {
    let lastYearSeen: number | undefined
    for (let batch = 0; batch < 5; batch++) {
      const pastLastYear =
        lastYearSeen === undefined
          ? {}
          : order === 'ASC'
            ? { gt: lastYearSeen }
            : { lt: lastYearSeen }
      const data = await this.client.query<{ performances: Edges<{ year: number; date: string }> }>(
        `query ($filter: Filter_Performance) {
          performances(filter: $filter, first: 50) { edges { node { year date } } }
        }`,
        { filter: { artist: { eq: id }, year: { sort: order, ...pastLastYear } } }
      )
      const performances = data.performances.edges.map(({ node }) => node)
      if (performances.length === 0) return undefined
      const dated = performances.find(
        (performance) => performance.year > 0 && !performance.date.startsWith('?')
      )
      if (dated) return dated.year
      lastYearSeen = performances[performances.length - 1].year
    }
    return undefined
  }

  /**
   * Counts a band's shows in a year.
   *
   * @param id - etree's artist id.
   * @param year - The year.
   * @returns The number of shows.
   */
  async countYear(id: string, year: number): Promise<number> {
    const data = await this.client.query<{ performances: { totalCount: number } }>(
      `query ($artist: ID, $year: Int) {
        performances(filter: { artist: { eq: $artist }, year: { eq: $year } }, first: 0) { totalCount }
      }`,
      { artist: id, year }
    )
    return data.performances.totalCount
  }

  /**
   * Lists a band's shows on a date, or in a year (and month).
   *
   * @param id - etree's artist id.
   * @param query - The date, or year and optional month.
   * @returns Matching shows, oldest first.
   */
  async shows(id: string, query: ShowQuery): Promise<ShowSummary[]> {
    // etree keeps dates as "mm/dd/yy": match a whole date, or a month by its "mm/" start.
    let year: number
    let dateFilter = {}
    if ('date' in query) {
      const etree = toEtreeDate(query.date)
      year = etree.year
      dateFilter = { date: { eq: etree.date } }
    } else {
      year = query.year
      if (query.month) {
        dateFilter = { date: { startswith: `${String(query.month).padStart(2, '0')}/` } }
      }
    }
    const data = await this.client.query<{ performances: Edges<EtreePerformance> }>(
      `query ($filter: Filter_Performance) {
        performances(filter: $filter, first: ${MAX_SHOWS}) { edges { node { ${PERFORMANCE_FIELDS} } } }
      }`,
      { filter: { artist: { eq: id }, year: { eq: year }, ...dateFilter } }
    )
    const shows = data.performances.edges.map(({ node }) => {
      this.performances.set(node.id, node)
      return toShowSummary(node)
    })
    return shows.sort((a, b) => a.date.localeCompare(b.date))
  }

  /**
   * Opens a show for tagging, from its set lists — or, when the folder's
   * recording (its shnid) is one of the show's sources, from that recording.
   *
   * @param id - "etree-<performance id>", as listed.
   * @param fallbackArtist - The band's name, if the performance doesn't say.
   * @param shnid - The folder's shnid, if it has one.
   * @returns The show, its tracks and a suggested album title.
   * @throws If etree doesn't have the show, or lists no songs for it.
   */
  async open(id: string, fallbackArtist = '', shnid?: number): Promise<LookupResult> {
    const performanceId = Number(id.replace(/^etree-/, ''))
    if (shnid !== undefined) {
      const source = await this.openSource(shnid, fallbackArtist).catch(() => undefined)
      if (source?.fromEtree === performanceId) return source
    }
    let found = this.performances.get(performanceId)
    if (!found) {
      const data = await this.client.query<{ performance: EtreePerformance | null }>(
        `query ($id: Int!) { performance(id: $id) { ${PERFORMANCE_FIELDS} } }`,
        { id: performanceId }
      )
      if (!data.performance) throw new Error('etreedb.org no longer has that show.')
      found = data.performance
      this.performances.set(performanceId, found)
    }
    const tracks = toTracks(found)
    if (tracks.length === 0) {
      throw new Error('etreedb.org has this show but no songs listed for it.')
    }
    const show = toShowInfo(found, fallbackArtist)
    const { title, issues } = buildAlbumTitle(show, 'etree')
    return { show, tracks, suggestedTitle: title, titleIssues: issues, fromEtree: performanceId }
  }

  /**
   * Opens one recording for tagging: the tracks from its info file (or, if
   * that lists none, its show's set lists).
   *
   * @param shnid - The recording's id on etreedb.org.
   * @param fallbackArtist - The band's name, if the performance doesn't say.
   * @returns The show, its tracks and a suggested album title.
   * @throws If etree doesn't have the recording, or lists no songs for it.
   */
  async openSource(shnid: number, fallbackArtist = ''): Promise<LookupResult> {
    const data = await this.client.query<{ source: EtreeSource | null }>(
      `query ($id: Int!) { source(id: $id) { id textdoc performance { ${PERFORMANCE_FIELDS} } } }`,
      { id: shnid }
    )
    const performance = data.source?.performance
    if (!performance) throw new Error(`etreedb.org has no recording with shnid ${shnid}.`)
    this.performances.set(performance.id, performance)
    const fromText = tracksFromTextdoc(data.source!.textdoc)
    const tracks = fromText.length > 0 ? fromText : toTracks(performance)
    if (tracks.length === 0) {
      throw new Error(`etreedb.org has shnid ${shnid} but no songs listed for it.`)
    }
    const show = toShowInfo(performance, fallbackArtist)
    const { title, issues } = buildAlbumTitle(show, 'etree')
    return {
      show,
      tracks,
      suggestedTitle: title,
      titleIssues: issues,
      fromEtree: performance.id,
      fromShnid: shnid
    }
  }
}
