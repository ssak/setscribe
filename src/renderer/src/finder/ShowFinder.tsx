// The show search: where to search and how, the band and date form, the
// exact recording on etree (by the folder's shnid), and what was found.

import { useReducer, useRef, useState, type FormEvent } from 'react'
import { MONTH_NAMES, parseDateQuery } from '../../../shared/dates'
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
import { finderReducer, initialFinderState } from './finder-state'
import { cleanError } from '../../../shared/errors'
import { ShowList, type ExactShow } from './ShowList'
import { YearBrowser } from './YearBrowser'
import { plural } from '../../../shared/text'
import { useStoredState } from '../stored'
import styles from './ShowFinder.module.css'

/**
 * Describes a date search for headings and messages.
 *
 * @param query - A year, year and month, or full date.
 * @returns e.g. "in 1977", "in May 1977" or "on 1977-05-08".
 */
function describe(query: Exclude<DateQuery, { kind: 'any' }>): string {
  switch (query.kind) {
    case 'day':
      return `on ${query.date}`
    case 'month':
      return `in ${MONTH_NAMES[query.month - 1]} ${query.year}`
    case 'year':
      return `in ${query.year}`
  }
}

interface Props {
  /** Called with the chosen show's details once the user has opened it. */
  onOpen: (result: LookupResult) => void
  /** Called when a new search starts. */
  onSearch?: () => void
  /** Values to start with (e.g. suggested by the chosen folder) instead of the defaults. */
  initial?: { band?: string; date?: string; shnid?: number }
  /** Says where the starting values came from, e.g. "Filled in from the folder…". */
  note?: string
  /** Whether there's a setlist.fm API key (without one, "both" searches etree alone). */
  hasKey?: boolean
}

/**
 * Finds a show on etreedb.org, setlist.fm or both (a remembered choice): a
 * band (chosen from a list when ambiguous) and an optional date in
 * yyyy-mm-dd form. With both, the shows found on each are listed together.
 * No date browses the band's years; a year, month or full date lists
 * matching shows. A search that finds exactly one show opens it; otherwise
 * nothing opens until the user clicks Open.
 *
 * The exact recording can be opened from etree by the shnid the folder names
 * (shown, not typed): by hand, or (a remembered option) before every search. Another
 * remembered option searches the other source when the chosen one finds
 * nothing. Nothing is looked up until the user clicks.
 *
 * @param props - The component's props.
 * @param props.onOpen - Called with the show the user opened.
 * @param props.onSearch - Called when a new search starts.
 * @param props.initial - Band, date and shnid to start with.
 * @param props.note - Where the starting values came from.
 * @param props.hasKey - Whether there's a setlist.fm API key.
 * @returns The finder.
 */
export function ShowFinder({
  onOpen,
  onSearch,
  initial,
  note,
  hasKey = false
}: Props): React.JSX.Element {
  const [band, setBand] = useState<string>(initial?.band ?? '')
  const [dateText, setDateText] = useState(initial?.date ?? '')
  const [state, dispatch] = useReducer(finderReducer, initialFinderState)
  const { stage, openedId, openingId, openError, collapsed, fallbackNote, exactNote } = state
  /** The show holding the folder's recording, once found by its shnid: listed first. */
  const [exact, setExact] = useState<ExactShow>()
  /** The latest search's id; async work for an older search is dropped. */
  const latestSearch = useRef(0)
  const [stored, setChoice] = useStoredState<string>('setscribe.search', '')
  const [exactFirst, setExactFirst] = useStoredState<boolean>('setscribe.search.exact-first', true)
  const [fallback, setFallback] = useStoredState<boolean>('setscribe.search.fallback', true)
  // Until one is chosen: both with a setlist.fm key, else etree (which needs none).
  const choice: SearchChoice =
    stored === 'etree' || stored === 'setlistfm' || stored === 'both'
      ? stored
      : hasKey
        ? 'both'
        : 'etree'

  const query = parseDateQuery(dateText)
  const busy = stage.kind === 'searching'
  /** The recording's id on etree, from the folder's or its text files' names. */
  const shnid = initial?.shnid
  const tryExact = exactFirst && shnid !== undefined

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
   * @param q - The date query.
   * @param autoOpen - Whether to open the only show found.
   * @returns Null when listed (or opened), else why nothing was found.
   * @throws The first source's error if no source could list shows.
   */
  async function browse(
    searchId: number,
    artists: ArtistMatch[],
    q: DateQuery,
    autoOpen = true
  ): Promise<string | null> {
    const [artist] = artists
    if (q.kind === 'any') {
      dispatch({ type: 'years', searchId, artist })
      return null
    }
    dispatch({ type: 'searching', searchId })
    const query =
      q.kind === 'day'
        ? { date: q.date }
        : { year: q.year, ...(q.kind === 'month' ? { month: q.month } : {}) }
    const settled = await Promise.allSettled(
      artists.map((a) => catalog(sourceOf(a)).shows(a.mbid, query))
    )
    const listed = settled.filter((r) => r.status === 'fulfilled')
    if (listed.length === 0) throw (settled[0] as PromiseRejectedResult).reason
    const shows = listed.flatMap((r) => r.value).sort((a, b) => a.date.localeCompare(b.date))
    if (shows.length === 0) return `No shows found for ${artist.name} ${describe(q)}.`
    dispatch({
      type: 'listed',
      searchId,
      artist,
      heading: `${plural(shows.length, 'show')} by ${artist.name} ${describe(q)}`,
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
   * @param q - The date query.
   * @param autoOpen - Whether to open the only show found.
   * @returns Null when something is shown, else why nothing was found.
   * @throws The first source's error if no source could be searched.
   */
  async function searchOn(
    searchId: number,
    sources: ShowSource[],
    name: string,
    q: DateQuery,
    autoOpen = true
  ): Promise<string | null> {
    const settled = await Promise.allSettled(sources.map((src) => catalog(src).findArtists(name)))
    const found = settled.filter((r) => r.status === 'fulfilled').map((r) => r.value)
    if (found.length === 0) throw (settled[0] as PromiseRejectedResult).reason
    const exact = found.flatMap((f) => (f.exact ? [f.exact] : []))
    if (exact.length > 0) return browse(searchId, exact, q, autoOpen)
    const candidates = found.flatMap((f) => f.candidates)
    if (candidates.length === 0) return `No band called “${name}” found.`
    dispatch({
      type: 'pick-artist',
      searchId,
      name,
      candidates,
      // More bands can be asked for from setlist.fm alone.
      nextPage: sources.length === 1 ? found[0].nextPage : undefined,
      query: q
    })
    return null
  }

  /**
   * Opens the folder's exact recording on etree, by its shnid.
   *
   * @param searchId - The search this belongs to.
   * @returns The recording, or why it couldn't be opened.
   */
  async function findExact(searchId: number): Promise<LookupResult | string> {
    dispatch({ type: 'searching', searchId, label: `Opening shnid ${shnid} on etree…` })
    try {
      return await window.api.etree.openSource(shnid!, band.trim())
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
   * Opens the exact recording by hand, by the folder's shnid.
   *
   * @returns Resolves when it's open (or an error is shown).
   */
  async function lookUpExact(): Promise<void> {
    const searchId = ++latestSearch.current
    onSearch?.()
    dispatch({ type: 'search', searchId })
    const found = await findExact(searchId)
    if (typeof found === 'string') dispatch({ type: 'failed', searchId, message: found })
    else openExact(searchId, found)
  }

  /**
   * Runs the search: the exact recording first (if that option is on and the
   * folder gave a shnid), then the band and date on the chosen
   * sources, then on the other source if that option is on and nothing was found.
   *
   * @returns Resolves when results, a show or an error are shown.
   */
  async function search(): Promise<void> {
    if (!query) return
    const name = band.trim()
    const searchId = ++latestSearch.current
    // A new search never carries over the open show.
    onSearch?.()
    dispatch({ type: 'search', searchId })
    if (tryExact) {
      const found = await findExact(searchId)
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
    const other = fallback && choice !== 'both' ? otherSource(choice, hasKey) : undefined
    let outcome: string | null
    try {
      outcome = await searchOn(searchId, sourcesFor(choice, hasKey), name, query)
    } catch (err) {
      outcome = cleanError(err)
    }
    if (outcome !== null && other) {
      dispatch({
        type: 'fell-back',
        searchId,
        message: `${SOURCE_NAMES[choice as ShowSource]}: ${outcome} Searched ${SOURCE_NAMES[other]} instead.`
      })
      try {
        outcome = await searchOn(searchId, [other], name, query)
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
   * @param q - The date search.
   * @returns Resolves when results (or an error) are shown.
   */
  async function pickArtist(artist: ArtistMatch, q: DateQuery): Promise<void> {
    const searchId = latestSearch.current
    try {
      const outcome = await browse(searchId, [artist], q)
      if (outcome !== null) dispatch({ type: 'failed', searchId, message: outcome })
    } catch (err) {
      dispatch({ type: 'failed', searchId, message: cleanError(err) })
    }
  }

  const listProps = { openedId, openingId }
  // A band list from both sources says where each band was found.
  const mixedArtists =
    stage.kind === 'pick-artist' && new Set(stage.candidates.map(sourceOf)).size > 1
  const other = choice === 'both' ? undefined : choice === 'etree' ? 'setlistfm' : 'etree'

  return (
    <div className="show-finder">
      {note && <p className="notice">{note}</p>}
      <fieldset className={`plain ${styles.sources}`}>
        <legend>Search on</legend>
        {(['etree', 'setlistfm', 'both'] as const).map((c) => (
          <label key={c} className="checkbox">
            <input
              type="radio"
              name="search-source"
              checked={choice === c}
              onChange={() => setChoice(c)}
            />
            {c === 'both' ? 'Both' : SOURCE_NAMES[c]}
          </label>
        ))}
        {!hasKey && choice !== 'etree' && (
          <span className="hint small">
            {choice === 'both'
              ? 'Without a setlist.fm API key, only etree is searched.'
              : 'setlist.fm needs an API key; you’ll be asked for one.'}
          </span>
        )}
      </fieldset>
      <details className={styles.options}>
        <summary>Search options</summary>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={exactFirst}
            onChange={(e) => setExactFirst(e.target.checked)}
          />
          Look for the exact recording on etree first, when the folder gives its shnid
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={fallback}
            onChange={(e) => setFallback(e.target.checked)}
          />
          If nothing is found, search the other source
          {other === 'setlistfm' && !hasKey && (
            <span className="hint small"> (setlist.fm needs an API key)</span>
          )}
        </label>
      </details>
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void search()
        }}
        className={styles.lookup}
      >
        <label>
          Band
          <input value={band} onChange={(e) => setBand(e.target.value)} placeholder="e.g. Phish" />
        </label>
        <label>
          Date (optional)
          <input
            value={dateText}
            onChange={(e) => setDateText(e.target.value)}
            placeholder="yyyy-mm-dd"
            className={query ? '' : 'invalid'}
            aria-invalid={!query}
            aria-describedby="date-help"
          />
        </label>
        <button
          type="submit"
          className="primary"
          disabled={busy || !query || (!band.trim() && !tryExact)}
        >
          {busy ? 'Searching…' : 'Find shows'}
        </button>
      </form>
      <p id="date-help" className={query ? 'hint' : 'error'}>
        {query
          ? 'Leave the date empty to browse every year, or give a year (1977), a month (1977-05) or a date (1977-05-08).'
          : 'Use yyyy, yyyy-mm or yyyy-mm-dd, e.g. 1977, 1977-05 or 1977-05-08.'}
      </p>

      {shnid !== undefined && (
        <div className={styles.exact} role="group" aria-label="Exact recording">
          <span>
            Exact recording: <strong>shnid {shnid}</strong>, from the folder
          </span>
          <button type="button" disabled={busy} onClick={() => void lookUpExact()}>
            Look up shnid
          </button>
        </div>
      )}

      {stage.kind === 'searching' && stage.label && (
        <p className="hint" role="status">
          {stage.label}
        </p>
      )}

      {fallbackNote && <p className="notice">{fallbackNote}</p>}

      {exactNote && <p className="notice">{exactNote}</p>}

      {stage.kind === 'error' && (
        <p className="error" role="alert">
          {stage.message}
        </p>
      )}

      {stage.kind === 'pick-artist' && (
        <div className={styles.artistPicker}>
          <h2>Which band did you mean?</h2>
          <ul>
            {stage.candidates.map((a) => (
              <li key={`${sourceOf(a)}:${a.mbid}`}>
                <button type="button" onClick={() => void pickArtist(a, stage.query)}>
                  {a.name}
                </button>
                {a.disambiguation && <span className="muted small"> {a.disambiguation}</span>}
                {mixedArtists && (
                  <span className="muted small"> · {SOURCE_NAMES[sourceOf(a)]}</span>
                )}
              </li>
            ))}
          </ul>
          {stage.nextPage && (
            <button type="button" onClick={() => void moreArtists()}>
              More bands…
            </button>
          )}
        </div>
      )}

      {(stage.kind === 'years' || stage.kind === 'list') && collapsed && (
        <div className="actions">
          <button type="button" onClick={() => dispatch({ type: 'show-list' })}>
            Choose another show
          </button>
        </div>
      )}

      {openError && (
        <p className="error" role="alert">
          {openError}
        </p>
      )}

      {/* Kept mounted while collapsed so year counts and expanded years aren't lost. */}
      <div hidden={collapsed}>
        {stage.kind === 'years' && (
          <YearBrowser
            artist={stage.artist}
            exact={exact}
            {...listProps}
            onOpen={(s) => void open(s, stage.artist)}
          />
        )}
        {stage.kind === 'list' && (
          <>
            <h2 className={styles.listHeading}>{stage.heading}</h2>
            <ShowList
              shows={stage.shows}
              showSource={new Set(stage.shows.map(sourceOf)).size > 1}
              exact={exact}
              {...listProps}
              onOpen={(s) => void open(s, stage.artist)}
            />
          </>
        )}
      </div>
    </div>
  )
}
