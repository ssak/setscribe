import { useReducer, useRef, useState, type FormEvent } from 'react'
import { MONTH_NAMES, parseDateQuery } from '../../shared/dates'
import type { ArtistMatch, DateQuery, LookupResult, ShowSummary } from '../../shared/types'
import { finderReducer, initialFinderState } from './finder-state'
import { cleanError } from './errors'
import { ShowList } from './ShowList'
import { YearBrowser } from './YearBrowser'
import { plural } from '../../shared/text'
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
  /** Called when a new search starts, so whatever show was open is closed. */
  onSearch: () => void
  /** Values to start with (e.g. suggested by the chosen folder) instead of the defaults. */
  initial?: { band?: string; date?: string }
  /** Edits the folder's own tags instead of a show's (the Edit tags button beside Find shows). */
  onEditTags?: () => void
  /**
   * Why Edit tags can't be used yet (e.g. no folder is open). Clicking it then
   * shows this as a warning instead of calling `onEditTags`.
   */
  editTagsBlocked?: string
  /**
   * Fills in the show from a setlist text file the user chooses (the Use text
   * file button).
   *
   * @returns A warning to show if the chosen file can't be used.
   */
  onUseText?: () => Promise<string | undefined>
  /** Why Use text file can't be used yet; clicking it then shows this as a warning. */
  useTextBlocked?: string
  /** Says where the starting values came from, e.g. "Filled in from the folder…". */
  note?: string
}

/**
 * Finds a show: a band (chosen from a list when ambiguous) and an optional
 * date in yyyy-mm-dd form. No date browses the band's years; a year, month or
 * full date lists matching shows. A search that finds exactly one show opens
 * it; otherwise nothing opens until the user clicks Open. Each new search
 * closes the open show.
 *
 * @param props - The component's props.
 * @param props.onOpen - Called with the show the user opened.
 * @param props.onSearch - Called when a new search starts.
 * @param props.initial - Band and date to start with.
 * @param props.onEditTags - Edits the folder's own tags.
 * @param props.editTagsBlocked - Why Edit tags can't be used yet, if it can't.
 * @param props.onUseText - Fills in the show from a text file the user chooses.
 * @param props.useTextBlocked - Why Use text file can't be used yet, if it can't.
 * @param props.note - Where the starting values came from.
 * @returns The finder.
 */
export function ShowFinder({
  onOpen,
  onSearch,
  initial,
  onEditTags,
  editTagsBlocked,
  onUseText,
  useTextBlocked,
  note
}: Props): React.JSX.Element {
  const [band, setBand] = useState<string>(initial?.band ?? '')
  const [dateText, setDateText] = useState(initial?.date ?? '')
  const [state, dispatch] = useReducer(finderReducer, initialFinderState)
  const { stage, openedId, openingId, openError, collapsed } = state
  /** The latest search's id; async work for an older search is dropped. */
  const latestSearch = useRef(0)

  /** Which button was clicked while it couldn't be used; its warning shows until it can. */
  const [tried, setTried] = useState<'edit' | 'text' | null>(null)
  /** Why the text file just chosen couldn't be used. */
  const [textWarning, setTextWarning] = useState<string | undefined>()
  const warning =
    tried === 'edit' ? editTagsBlocked : tried === 'text' ? useTextBlocked : textWarning

  const query = parseDateQuery(dateText)
  const busy = stage.kind === 'searching'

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
    show: Pick<ShowSummary, 'id' | 'artist'>,
    artist: ArtistMatch
  ): Promise<void> {
    const searchId = latestSearch.current
    dispatch({ type: 'opening', searchId, id: show.id })
    try {
      const result = await window.api.setlist.open(show.id, show.artist || artist.name)
      if (latestSearch.current !== searchId) return
      dispatch({ type: 'opened', searchId, id: show.id })
      onOpen(result)
    } catch (err) {
      dispatch({ type: 'open-failed', searchId, message: cleanError(err) })
    }
  }

  /**
   * Shows what the date asks for, once the band is known: the year browser for
   * no date, otherwise the list of matching shows (or a message if none).
   *
   * @param searchId - The search this belongs to.
   * @param artist - The band.
   * @param q - The date search.
   * @returns Resolves when the list is shown.
   * @throws If listing the shows fails.
   */
  async function browse(searchId: number, artist: ArtistMatch, q: DateQuery): Promise<void> {
    if (q.kind === 'any') {
      dispatch({ type: 'years', searchId, artist })
      return
    }
    dispatch({ type: 'searching', searchId })
    const shows = await window.api.setlist.shows(
      artist.mbid,
      q.kind === 'day'
        ? { date: q.date }
        : { year: q.year, ...(q.kind === 'month' ? { month: q.month } : {}) }
    )
    if (shows.length === 0) {
      dispatch({
        type: 'failed',
        searchId,
        message: `No shows found for ${artist.name} ${describe(q)}.`
      })
      return
    }
    dispatch({
      type: 'listed',
      searchId,
      artist,
      heading: `${plural(shows.length, 'show')} by ${artist.name} ${describe(q)}`,
      shows
    })
    // Only one show matches, so there's nothing to choose: open it.
    if (shows.length === 1) await open(shows[0], artist)
  }

  /**
   * Starts a new search: closes the open show, finds the band, and either
   * browses its shows or asks which band was meant.
   *
   * @returns Resolves when results (or an error) are shown.
   */
  async function search(): Promise<void> {
    if (!query) return
    // Find shows stays disabled until a band is typed.
    const name = band.trim()
    const searchId = ++latestSearch.current
    // A new search never carries over the open show.
    onSearch()
    dispatch({ type: 'search', searchId })
    try {
      const found = await window.api.setlist.findArtists(name)
      if (found.exact) await browse(searchId, found.exact, query)
      else
        dispatch({
          type: 'pick-artist',
          searchId,
          name,
          candidates: found.candidates,
          nextPage: found.nextPage,
          query
        })
    } catch (err) {
      dispatch({ type: 'failed', searchId, message: cleanError(err) })
    }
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
      await browse(searchId, artist, q)
    } catch (err) {
      dispatch({ type: 'failed', searchId, message: cleanError(err) })
    }
  }

  const listProps = { openedId, openingId }

  return (
    <div className="show-finder">
      {note && <p className="notice">{note}</p>}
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
        <button type="submit" className="primary" disabled={busy || !query || !band.trim()}>
          {busy ? 'Searching…' : 'Find shows'}
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => {
            if (editTagsBlocked) setTried('edit')
            else onEditTags?.()
          }}
          title="No show on setlist.fm? Edit the tags the folder’s files already have."
        >
          Edit tags
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => {
            setTextWarning(undefined)
            if (useTextBlocked) setTried('text')
            else {
              setTried(null)
              void onUseText?.().then(setTextWarning)
            }
          }}
          title="Fill in the show from a setlist text file kept with the recording."
        >
          Use text file
        </button>
      </form>
      {warning && (
        <p className="warning" role="alert">
          {warning}
        </p>
      )}
      <p id="date-help" className={query ? 'hint' : 'error'}>
        {query
          ? 'Leave the date empty to browse every year, or give a year (1977), a month (1977-05) or a date (1977-05-08).'
          : 'Use yyyy, yyyy-mm or yyyy-mm-dd, e.g. 1977, 1977-05 or 1977-05-08.'}
      </p>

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
              <li key={a.mbid}>
                <button type="button" onClick={() => void pickArtist(a, stage.query)}>
                  {a.name}
                </button>
                {a.disambiguation && <span className="muted small"> {a.disambiguation}</span>}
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
            {...listProps}
            onOpen={(s) => void open(s, stage.artist)}
          />
        )}
        {stage.kind === 'list' && (
          <>
            <h2 className={styles.listHeading}>{stage.heading}</h2>
            <ShowList
              shows={stage.shows}
              {...listProps}
              onOpen={(s) => void open(s, stage.artist)}
            />
          </>
        )}
      </div>
    </div>
  )
}
