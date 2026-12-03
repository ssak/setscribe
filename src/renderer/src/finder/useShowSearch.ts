// Running the show search: the band on each source, its years or shows, the
// exact recording by shnid, falling back to the other source, and opening a
// show. Only the latest search may change what's shown.

import { useReducer, useRef, useState } from 'react'
import { MONTH_NAMES } from '../../../shared/dates'
import { cleanError } from '../../../shared/errors'
import { plural } from '../../../shared/text'
import type {
  ArtistMatch,
  DateQuery,
  LookupResult,
  ShowSource,
  ShowSummary
} from '../../../shared/types'
import {
  catalog,
  openShow,
  otherSource,
  SOURCE_NAMES,
  sourceOf,
  sourcesFor,
  type SearchChoice
} from './catalog'
import { finderReducer, initialFinderState, type FinderState } from './finder-state'
import type { ExactShow } from './ShowList'

/**
 * Describes a date search for headings and messages.
 *
 * @param query - A year, year and month, or full date.
 * @returns e.g. "in 1977", "in May 1977" or "on 1977-05-08".
 */
function describeDateQuery(query: Exclude<DateQuery, { kind: 'any' }>): string {
  switch (query.kind) {
    case 'day':
      return `on ${query.date}`
    case 'month':
      return `in ${MONTH_NAMES[query.month - 1]} ${query.year}`
    case 'year':
      return `in ${query.year}`
  }
}

/** What the search needs from the finder. */
interface Options {
  /** Called with the chosen show's details once it's open. */
  onOpen: (result: LookupResult) => void
  /** Called when a new search starts. */
  onSearch?: () => void
  /** The recording's id on etree, from the folder's or its text files' names. */
  shnid?: number
  /** Whether there's a setlist.fm API key (without one, "both" searches etree alone). */
  hasKey: boolean
}

/** What to search for, and how. */
export interface SearchRequest {
  /** The band typed (trimmed). */
  name: string
  /** The date typed. */
  query: DateQuery
  /** Which sources to search. */
  choice: SearchChoice
  /** Look for the exact recording (by shnid) first. */
  exactFirst: boolean
  /** Search the other source when the chosen one finds nothing. */
  fallback: boolean
}

/** The search's state, and what can be done with it. */
export interface ShowSearch {
  /** What the finder shows. */
  state: FinderState
  /** The show holding the folder's recording, once found by its shnid: listed first. */
  exact: ExactShow | undefined
  /** Starts a new search. */
  search: (request: SearchRequest) => Promise<void>
  /** Opens the folder's recording by its shnid, as a new search. */
  lookUpExact: (name: string) => Promise<void>
  /** Opens a listed show. */
  open: (show: Pick<ShowSummary, 'id' | 'artist' | 'source'>, artist: ArtistMatch) => Promise<void>
  /** Adds the next page of bands to the band list. */
  moreArtists: () => Promise<void>
  /** Carries on the search with the band chosen from the list. */
  pickArtist: (artist: ArtistMatch, dateQuery: DateQuery) => Promise<void>
  /** Shows the list again after a show was opened. */
  showList: () => void
}

/**
 * Runs the show search on etreedb.org, setlist.fm or both. No date browses
 * the band's years; a year, month or full date lists matching shows. A search
 * that finds exactly one show opens it. The exact recording can be opened
 * from etree by the folder's shnid, by hand or before every search; and a
 * search that finds nothing can be run again on the other source.
 *
 * @param options - What to call, the folder's shnid and whether there's a key.
 * @param options.onOpen - Called with the show opened.
 * @param options.onSearch - Called when a new search starts.
 * @param options.shnid - The folder's shnid.
 * @param options.hasKey - Whether there's a setlist.fm API key.
 * @returns The state and the actions.
 */
export function useShowSearch({ onOpen, onSearch, shnid, hasKey }: Options): ShowSearch {
  const [state, dispatch] = useReducer(finderReducer, initialFinderState)
  const [exact, setExact] = useState<ExactShow>()
  /** The latest search's id; async work for an older search is dropped. */
  const latestSearch = useRef(0)

  /**
   * Loads the show the user clicked, then hides the list behind "Choose another
   * show". An error is shown and the list kept if it can't be loaded. If a new
   * search starts meanwhile, the show isn't opened.
   *
   * @param show - The show's id and artist.
   * @param artist - The band, whose name is used if the show doesn't name one.
   * @returns Resolves when the show is open or has failed to load.
   */
  async function open(
    show: Pick<ShowSummary, 'id' | 'artist' | 'source'>,
    artist: ArtistMatch
  ): Promise<void> {
    const searchId = latestSearch.current
    dispatch({ type: 'opening', searchId, id: show.id })
    try {
      // The show found by its shnid opens that recording.
      const recording = show.id === exact?.id ? exact.shnid : shnid
      const result = await openShow(show, show.artist || artist.name, recording)
      if (latestSearch.current !== searchId) return
      dispatch({ type: 'opened', searchId, id: show.id })
      onOpen(result)
    } catch (err) {
      dispatch({ type: 'open-failed', searchId, message: cleanError(err) })
    }
  }

  /**
   * Shows a band's years (no date), or lists its shows for a year, month or
   * date — on each source the band was found on, listed together by date —
   * and opens the show if there's only one.
   *
   * @param searchId - The search this belongs to.
   * @param artists - The band, as found on each source (the first one names it).
   * @param dateQuery - The date query.
   * @param autoOpen - Whether to open the only show found.
   * @returns Null when listed (or opened), else why nothing was found.
   * @throws The first source's error if no source could list shows.
   */
  async function browse(
    searchId: number,
    artists: ArtistMatch[],
    dateQuery: DateQuery,
    autoOpen = true
  ): Promise<string | null> {
    const [artist] = artists
    if (dateQuery.kind === 'any') {
      dispatch({ type: 'years', searchId, artist })
      return null
    }
    dispatch({ type: 'searching', searchId })
    const showQuery =
      dateQuery.kind === 'day'
        ? { date: dateQuery.date }
        : {
            year: dateQuery.year,
            ...(dateQuery.kind === 'month' ? { month: dateQuery.month } : {})
          }
    const settled = await Promise.allSettled(
      artists.map((band) => catalog(sourceOf(band)).shows(band.mbid, showQuery))
    )
    const listed = settled.filter((outcome) => outcome.status === 'fulfilled')
    if (listed.length === 0) throw (settled[0] as PromiseRejectedResult).reason
    const shows = listed
      .flatMap((outcome) => outcome.value)
      .sort((a, b) => a.date.localeCompare(b.date))
    if (shows.length === 0)
      return `No shows found for ${artist.name} ${describeDateQuery(dateQuery)}.`
    dispatch({
      type: 'listed',
      searchId,
      artist,
      heading: `${plural(shows.length, 'show')} by ${artist.name} ${describeDateQuery(dateQuery)}`,
      shows
    })
    // Only one show matches, so there's nothing to choose: open it.
    if (shows.length === 1 && autoOpen) await open(shows[0], artist)
    return null
  }

  /**
   * Searches some sources for the band, then browses or lists its shows (or
   * asks which band was meant).
   *
   * @param searchId - The search this belongs to.
   * @param sources - Where to search.
   * @param name - The band typed.
   * @param dateQuery - The date query.
   * @param autoOpen - Whether to open the only show found.
   * @returns Null when something is shown, else why nothing was found.
   * @throws The first source's error if no source could be searched.
   */
  async function searchOn(
    searchId: number,
    sources: ShowSource[],
    name: string,
    dateQuery: DateQuery,
    autoOpen = true
  ): Promise<string | null> {
    const settled = await Promise.allSettled(
      sources.map((source) => catalog(source).findArtists(name))
    )
    const found = settled
      .filter((outcome) => outcome.status === 'fulfilled')
      .map((outcome) => outcome.value)
    if (found.length === 0) throw (settled[0] as PromiseRejectedResult).reason
    const exactBands = found.flatMap((bands) => (bands.exact ? [bands.exact] : []))
    if (exactBands.length > 0) return browse(searchId, exactBands, dateQuery, autoOpen)
    const candidates = found.flatMap((bands) => bands.candidates)
    if (candidates.length === 0) return `No band called “${name}” found.`
    dispatch({
      type: 'pick-artist',
      searchId,
      name,
      candidates,
      // More bands can be asked for from setlist.fm alone.
      nextPage: sources.length === 1 ? found[0].nextPage : undefined,
      query: dateQuery
    })
    return null
  }

  /**
   * Opens the folder's exact recording on etree, by its shnid.
   *
   * @param searchId - The search this belongs to.
   * @param name - The band typed, used if the recording doesn't name one.
   * @returns The recording, or why it couldn't be opened.
   */
  async function findExact(searchId: number, name: string): Promise<LookupResult | string> {
    dispatch({ type: 'searching', searchId, label: `Opening shnid ${shnid} on etree…` })
    try {
      return await window.api.etree.openSource(shnid!, name)
    } catch (err) {
      return cleanError(err)
    }
  }

  /**
   * Opens the recording found by its shnid, unless a newer search has
   * started, and remembers its show, so lists put it first.
   *
   * @param searchId - The search it was found for.
   * @param result - The recording.
   */
  function openExact(searchId: number, result: LookupResult): void {
    if (latestSearch.current !== searchId) return
    const id = `etree-${result.fromEtree}`
    setExact({ id, shnid: result.fromShnid! })
    const about = [result.show.artist, result.show.date].filter(Boolean).join(' · ')
    dispatch({
      type: 'exact-opened',
      searchId,
      id,
      message: `Opened shnid ${result.fromShnid} from etree: ${about}.`
    })
    onOpen(result)
  }

  /**
   * Starts a new search: the open show is closed and older searches' results dropped.
   *
   * @returns The new search's id.
   */
  function startSearch(): number {
    latestSearch.current += 1
    const searchId = latestSearch.current
    onSearch?.()
    dispatch({ type: 'search', searchId })
    return searchId
  }

  /**
   * Opens the exact recording by hand, by the folder's shnid.
   *
   * @param name - The band typed.
   * @returns Resolves when it's open (or an error is shown).
   */
  async function lookUpExact(name: string): Promise<void> {
    const searchId = startSearch()
    const found = await findExact(searchId, name)
    if (typeof found === 'string') dispatch({ type: 'failed', searchId, message: found })
    else openExact(searchId, found)
  }

  /**
   * Runs the search: the exact recording first (if asked and the folder gave
   * a shnid), then the band and date on the chosen sources, then on the other
   * source if asked and nothing was found.
   *
   * @param request - What to search for, and how.
   * @returns Resolves when results, a show or an error are shown.
   */
  async function search({
    name,
    query,
    choice,
    exactFirst,
    fallback
  }: SearchRequest): Promise<void> {
    const searchId = startSearch()
    if (exactFirst && shnid !== undefined) {
      const found = await findExact(searchId, name)
      if (typeof found !== 'string') {
        // The recording found beats any search by band and date, so it opens;
        // the band's shows are still listed, behind "Choose another show".
        if (name) {
          dispatch({ type: 'searching', searchId })
          await searchOn(searchId, sourcesFor(choice, hasKey), name, query, false).catch(() => null)
        }
        return openExact(searchId, found)
      }
      if (!name) {
        dispatch({ type: 'failed', searchId, message: `${found} Type a band to search by date.` })
        return
      }
      dispatch({ type: 'searching', searchId })
    }
    const fallbackSource = fallback && choice !== 'both' ? otherSource(choice, hasKey) : undefined
    let outcome: string | null
    try {
      outcome = await searchOn(searchId, sourcesFor(choice, hasKey), name, query)
    } catch (err) {
      outcome = cleanError(err)
    }
    if (outcome !== null && fallbackSource) {
      dispatch({
        type: 'fell-back',
        searchId,
        message: `${SOURCE_NAMES[choice as ShowSource]}: ${outcome} Searched ${SOURCE_NAMES[fallbackSource]} instead.`
      })
      try {
        outcome = await searchOn(searchId, [fallbackSource], name, query)
      } catch (err) {
        outcome = cleanError(err)
      }
    }
    if (outcome !== null) dispatch({ type: 'failed', searchId, message: outcome })
  }

  /**
   * Loads the next page of bands into the band list, skipping any already shown.
   *
   * @returns Resolves when the list has grown (or an error is shown).
   */
  async function moreArtists(): Promise<void> {
    const { stage } = state
    if (stage.kind !== 'pick-artist' || !stage.nextPage) return
    const searchId = latestSearch.current
    try {
      const more = await window.api.setlist.findArtists(stage.name, stage.nextPage)
      dispatch({
        type: 'more-artists',
        searchId,
        candidates: more.candidates,
        nextPage: more.nextPage
      })
    } catch (err) {
      dispatch({ type: 'failed', searchId, message: cleanError(err) })
    }
  }

  /**
   * Continues the search with the band the user chose.
   *
   * @param artist - The chosen band.
   * @param dateQuery - The date search.
   * @returns Resolves when results (or an error) are shown.
   */
  async function pickArtist(artist: ArtistMatch, dateQuery: DateQuery): Promise<void> {
    const searchId = latestSearch.current
    try {
      const outcome = await browse(searchId, [artist], dateQuery)
      if (outcome !== null) dispatch({ type: 'failed', searchId, message: outcome })
    } catch (err) {
      dispatch({ type: 'failed', searchId, message: cleanError(err) })
    }
  }

  return {
    state,
    exact,
    search,
    lookUpExact,
    open,
    moreArtists,
    pickArtist,
    showList: () => dispatch({ type: 'show-list' })
  }
}
