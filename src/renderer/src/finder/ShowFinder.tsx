// The show search: where to search and how, the band and date form, the
// exact recording on etree (by the folder's shnid), and what was found.

import { useState, type FormEvent } from 'react'
import { parseDateQuery } from '../../../shared/dates'
import type { LookupResult } from '../../../shared/types'
import { SOURCE_NAMES, sourceOf, type SearchChoice } from './catalog'
import { ShowList } from './ShowList'
import { useShowSearch } from './useShowSearch'
import { YearBrowser } from './YearBrowser'
import { useStoredState } from '../stored'
import styles from './ShowFinder.module.css'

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
  const [storedChoice, setChoice] = useStoredState<string>('setscribe.search', '')
  const [exactFirst, setExactFirst] = useStoredState<boolean>('setscribe.search.exact-first', true)
  const [fallback, setFallback] = useStoredState<boolean>('setscribe.search.fallback', true)
  // Until one is chosen: both with a setlist.fm key, else etree (which needs none).
  const choice: SearchChoice =
    storedChoice === 'etree' || storedChoice === 'setlistfm' || storedChoice === 'both'
      ? storedChoice
      : hasKey
        ? 'both'
        : 'etree'
  /** The recording's id on etree, from the folder's or its text files' names. */
  const shnid = initial?.shnid
  const finder = useShowSearch({ onOpen, onSearch, shnid, hasKey })
  const { exact } = finder
  const { stage, openedId, openingId, openError, collapsed, fallbackNote, exactNote } = finder.state

  const query = parseDateQuery(dateText)
  const busy = stage.kind === 'searching'
  const tryExact = exactFirst && shnid !== undefined
  const listProps = { openedId, openingId }
  // A band list from both sources says where each band was found.
  const mixedArtists =
    stage.kind === 'pick-artist' && new Set(stage.candidates.map(sourceOf)).size > 1

  return (
    <div className="show-finder">
      {note && <p className="notice">{note}</p>}
      <fieldset className={`plain ${styles.sources}`}>
        <legend>Search on</legend>
        {(['etree', 'setlistfm', 'both'] as const).map((option) => (
          <label key={option} className="checkbox">
            <input
              type="radio"
              name="search-source"
              checked={choice === option}
              onChange={() => setChoice(option)}
            />
            {option === 'both' ? 'Both' : SOURCE_NAMES[option]}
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
            onChange={(event) => setExactFirst(event.target.checked)}
          />
          Look for the exact recording on etree first, when the folder gives its shnid
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={fallback}
            onChange={(event) => setFallback(event.target.checked)}
          />
          If nothing is found, search the other source
          {choice === 'etree' && !hasKey && (
            <span className="hint small"> (setlist.fm needs an API key)</span>
          )}
        </label>
      </details>
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          if (query) void finder.search({ name: band.trim(), query, choice, exactFirst, fallback })
        }}
        className={styles.lookup}
      >
        <label>
          Band
          <input
            value={band}
            onChange={(event) => setBand(event.target.value)}
            placeholder="e.g. Phish"
          />
        </label>
        <label>
          Date (optional)
          <input
            value={dateText}
            onChange={(event) => setDateText(event.target.value)}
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
          <button
            type="button"
            disabled={busy}
            onClick={() => void finder.lookUpExact(band.trim())}
          >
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
            {stage.candidates.map((candidate) => (
              <li key={`${sourceOf(candidate)}:${candidate.mbid}`}>
                <button
                  type="button"
                  onClick={() => void finder.pickArtist(candidate, stage.query)}
                >
                  {candidate.name}
                </button>
                {candidate.disambiguation && (
                  <span className="muted small"> {candidate.disambiguation}</span>
                )}
                {mixedArtists && (
                  <span className="muted small"> · {SOURCE_NAMES[sourceOf(candidate)]}</span>
                )}
              </li>
            ))}
          </ul>
          {stage.nextPage && (
            <button type="button" onClick={() => void finder.moreArtists()}>
              More bands…
            </button>
          )}
        </div>
      )}

      {(stage.kind === 'years' || stage.kind === 'list') && collapsed && (
        <div className="actions">
          <button type="button" onClick={finder.showList}>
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
            onOpen={(show) => void finder.open(show, stage.artist)}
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
              onOpen={(show) => void finder.open(show, stage.artist)}
            />
          </>
        )}
      </div>
    </div>
  )
}
