// A band's years, counted in the background, each expanding to list its shows.

import { useEffect, useState } from 'react'
import type { ArtistMatch, ShowSummary } from '../../../shared/types'
import { cleanError } from '../../../shared/errors'
import { catalog, SOURCE_NAMES, sourceOf } from './catalog'
import { ShowList, type ExactShow } from './ShowList'
import { plural } from '../../../shared/text'
import styles from './YearBrowser.module.css'

interface Props {
  /** The band. */
  artist: ArtistMatch
  /** The show currently open, marked in the lists. */
  openedId?: string
  /** The show being loaded right now. */
  openingId?: string
  /** Called with the show the user chose. */
  onOpen: (show: ShowSummary) => void
  /** The show holding the folder's recording: listed first in its year, and marked. */
  exact?: ExactShow
}

/** An expanded year's shows: loading, loaded, or failed. */
type YearShows =
  { kind: 'loading' } | { kind: 'done'; shows: ShowSummary[] } | { kind: 'error'; message: string }

/**
 * Lists every year a band played, oldest first; expanding a year lists its
 * shows in date order. Years are counted in the background (one request
 * each) and years with no shows are hidden unless open; a failed count leaves
 * the year listed without a number. Counting stops when the browser closes.
 *
 * @param props - The component's props.
 * @param props.artist - The band.
 * @param props.openedId - The show currently open, marked in the lists.
 * @param props.openingId - The show being loaded right now.
 * @param props.onOpen - Called with the show the user chose.
 * @param props.exact - The show holding the folder's recording.
 * @returns The year browser.
 */
export function YearBrowser({
  artist,
  openedId,
  openingId,
  onOpen,
  exact
}: Props): React.JSX.Element {
  const [years, setYears] = useState<number[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** Shows per year; null when counting failed. */
  const [counts, setCounts] = useState<Record<number, number | null>>({})
  /** The expanded years' shows. */
  const [expanded, setExpanded] = useState<Record<number, YearShows>>({})

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const range = await catalog(sourceOf(artist)).yearRange(artist.mbid)
        if (cancelled) return
        const allYears = range
          ? Array.from(
              { length: range.last - range.first + 1 },
              (_, offset) => range.first + offset
            )
          : []
        setYears(allYears)
        for (const year of allYears) {
          // A failed count isn't fatal: the year just stays listed without one.
          const count = await catalog(sourceOf(artist))
            .countYear(artist.mbid, year)
            .catch(() => null)
          if (cancelled) return
          setCounts((previous) => ({ ...previous, [year]: count }))
        }
      } catch (err) {
        if (!cancelled) setError(cleanError(err))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [artist])

  /**
   * Expands a year (loading its shows) or collapses it. A result that arrives
   * after the year was collapsed is ignored.
   *
   * @param year - The year clicked.
   * @returns Resolves when the year's shows are shown (or an error is).
   */
  async function toggle(year: number): Promise<void> {
    if (expanded[year]) {
      setExpanded((previous) => {
        const remaining = { ...previous }
        delete remaining[year]
        return remaining
      })
      return
    }
    setExpanded((previous) => ({ ...previous, [year]: { kind: 'loading' } }))
    /**
     * Sets a year's shows, unless the year was collapsed meanwhile.
     *
     * @param yearShows - The shows, or why they couldn't be loaded.
     */
    const settle = (yearShows: YearShows): void =>
      setExpanded((previous) => (previous[year] ? { ...previous, [year]: yearShows } : previous))
    try {
      const shows = await catalog(sourceOf(artist)).shows(artist.mbid, { year })
      settle({ kind: 'done', shows })
      setCounts((previous) => ({ ...previous, [year]: shows.length }))
    } catch (err) {
      settle({ kind: 'error', message: cleanError(err) })
    }
  }

  if (error) return <p className="error">{error}</p>
  if (!years) return <p className="hint">Finding the years {artist.name} played…</p>
  const sourceName = SOURCE_NAMES[sourceOf(artist)]
  if (years.length === 0) {
    return (
      <p className="hint">
        {sourceName} has no shows for {artist.name}.
      </p>
    )
  }

  const counted = years.filter((year) => counts[year] !== undefined).length
  // Hide years with no shows, unless the user has one open.
  const visible = years.filter((year) => counts[year] !== 0 || expanded[year])

  return (
    <div className="year-browser">
      <p className="hint">
        {artist.name} on {sourceName}, {years[0]}–{years[years.length - 1]}.{' '}
        {counted < years.length
          ? `Counting shows… (${counted} of ${years.length} years)`
          : `${plural(visible.length, 'year')} with shows.`}
      </p>
      <ul className={styles.years}>
        {visible.map((year) => {
          const state = expanded[year]
          const count = counts[year]
          return (
            <li key={year}>
              <button
                type="button"
                className={styles.yearToggle}
                aria-expanded={!!state}
                onClick={() => void toggle(year)}
              >
                <span aria-hidden="true">{state ? '▾' : '▸'}</span> {year}
                <span className="muted small">
                  {count === undefined || count === null ? '' : ` · ${plural(count, 'show')}`}
                </span>
              </button>
              {state?.kind === 'loading' && <p className="hint">Loading {year}…</p>}
              {state?.kind === 'error' && <p className="error">{state.message}</p>}
              {state?.kind === 'done' &&
                (state.shows.length > 0 ? (
                  <div className={styles.yearShows}>
                    <ShowList
                      shows={state.shows}
                      openedId={openedId}
                      openingId={openingId}
                      onOpen={onOpen}
                      exact={exact}
                    />
                  </div>
                ) : (
                  <p className="hint">No shows listed for {year}.</p>
                ))}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
