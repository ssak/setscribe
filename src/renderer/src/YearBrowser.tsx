import { useEffect, useState } from 'react'
import type { ArtistMatch, ShowSummary } from '../../shared/setlist-types'
import { cleanError } from './errors'
import { ShowList } from './ShowList'

interface Props {
  artist: ArtistMatch
  openedId?: string
  openingId?: string
  onOpen: (show: ShowSummary) => void
}

type YearShows =
  { kind: 'loading' } | { kind: 'done'; shows: ShowSummary[] } | { kind: 'error'; message: string }

/**
 * Every year the band played, oldest first; expand a year to list its shows
 * in date order. Years are counted in the background (setlist.fm allows
 * about two requests a second) and years with no shows are dropped.
 */
export function YearBrowser({ artist, openedId, openingId, onOpen }: Props): React.JSX.Element {
  const [years, setYears] = useState<number[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** Shows per year; null when counting failed. */
  const [counts, setCounts] = useState<Record<number, number | null>>({})
  const [open, setOpen] = useState<Record<number, YearShows>>({})

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const range = await window.api.setlist.yearRange(artist.mbid)
        if (cancelled) return
        const list = range
          ? Array.from({ length: range.last - range.first + 1 }, (_, i) => range.first + i)
          : []
        setYears(list)
        for (const year of list) {
          // A failed count isn't fatal: the year just stays listed without one.
          const n = await window.api.setlist.countYear(artist.mbid, year).catch(() => null)
          if (cancelled) return
          setCounts((c) => ({ ...c, [year]: n }))
        }
      } catch (err) {
        if (!cancelled) setError(cleanError(err))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [artist.mbid])

  async function toggle(year: number): Promise<void> {
    if (open[year]) {
      setOpen((o) => {
        const next = { ...o }
        delete next[year]
        return next
      })
      return
    }
    setOpen((o) => ({ ...o, [year]: { kind: 'loading' } }))
    try {
      const shows = await window.api.setlist.shows(artist.mbid, { year })
      setOpen((o) => (o[year] ? { ...o, [year]: { kind: 'done', shows } } : o))
      setCounts((c) => ({ ...c, [year]: shows.length }))
    } catch (err) {
      setOpen((o) => (o[year] ? { ...o, [year]: { kind: 'error', message: cleanError(err) } } : o))
    }
  }

  if (error) return <p className="error">{error}</p>
  if (!years) return <p className="hint">Finding the years {artist.name} played…</p>
  if (years.length === 0) return <p className="hint">setlist.fm has no shows for {artist.name}.</p>

  const counted = years.filter((y) => counts[y] !== undefined).length
  // Hide years with no shows, unless the user has one open.
  const visible = years.filter((y) => counts[y] !== 0 || open[y])

  return (
    <div className="year-browser">
      <p className="hint">
        {artist.name} on setlist.fm, {years[0]}–{years[years.length - 1]}.{' '}
        {counted < years.length
          ? `Counting shows… (${counted} of ${years.length} years)`
          : `${visible.length} year${visible.length === 1 ? '' : 's'} with shows.`}
      </p>
      <ul className="years">
        {visible.map((year) => {
          const state = open[year]
          const n = counts[year]
          return (
            <li key={year}>
              <button
                type="button"
                className="year-toggle"
                aria-expanded={!!state}
                onClick={() => void toggle(year)}
              >
                <span aria-hidden="true">{state ? '▾' : '▸'}</span> {year}
                <span className="muted small">
                  {n === undefined || n === null ? '' : ` · ${n} show${n === 1 ? '' : 's'}`}
                </span>
              </button>
              {state?.kind === 'loading' && <p className="hint">Loading {year}…</p>}
              {state?.kind === 'error' && <p className="error">{state.message}</p>}
              {state?.kind === 'done' &&
                (state.shows.length > 0 ? (
                  <ShowList
                    shows={state.shows}
                    openedId={openedId}
                    openingId={openingId}
                    onOpen={onOpen}
                  />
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
