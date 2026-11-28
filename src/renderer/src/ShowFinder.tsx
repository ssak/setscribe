import { useState, type FormEvent } from 'react'
import {
  parseDateQuery,
  type ArtistMatch,
  type DateQuery,
  type LookupResult,
  type ShowSummary
} from '../../shared/setlist-types'
import { cleanError } from './errors'
import { ShowList } from './ShowList'
import { YearBrowser } from './YearBrowser'

type Stage =
  | { kind: 'idle' }
  | { kind: 'searching' }
  | { kind: 'error'; message: string }
  | {
      kind: 'pick-artist'
      name: string
      candidates: ArtistMatch[]
      nextPage?: number
      query: DateQuery
    }
  | { kind: 'years'; artist: ArtistMatch }
  | { kind: 'list'; artist: ArtistMatch; heading: string; shows: ShowSummary[] }

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
]

function describe(query: Exclude<DateQuery, { kind: 'any' }>): string {
  switch (query.kind) {
    case 'day':
      return `on ${query.date}`
    case 'month':
      return `in ${MONTHS[query.month - 1]} ${query.year}`
    case 'year':
      return `in ${query.year}`
  }
}

interface Props {
  /** Called with the chosen show's details once the user has opened it. */
  onOpen: (result: LookupResult) => void
  /** Called when a new search starts, so whatever show was open is closed. */
  onSearch: () => void
}

/**
 * Find a show: type a band (chosen from a list when the name is ambiguous)
 * and optionally a year, year-month or full date (yyyy-mm-dd). With no date,
 * browse the band's years; otherwise pick from the matching shows. Nothing
 * is opened until the user clicks Open, and each search closes the open show.
 */
export function ShowFinder({ onOpen, onSearch }: Props): React.JSX.Element {
  const [band, setBand] = useState('Grateful Dead')
  const [dateText, setDateText] = useState('')
  const [stage, setStage] = useState<Stage>({ kind: 'idle' })
  const [openedId, setOpenedId] = useState<string>()
  const [openingId, setOpeningId] = useState<string>()
  const [openError, setOpenError] = useState<string | null>(null)
  /** Hide the list once a show is open; "Choose another show" brings it back. */
  const [collapsed, setCollapsed] = useState(false)

  const query = parseDateQuery(dateText)
  const busy = stage.kind === 'searching'

  async function open(
    show: Pick<ShowSummary, 'id' | 'artist'>,
    artist: ArtistMatch
  ): Promise<void> {
    setOpeningId(show.id)
    setOpenError(null)
    try {
      const result = await window.api.setlist.open(show.id, show.artist || artist.name)
      setOpenedId(show.id)
      setCollapsed(true)
      onOpen(result)
    } catch (err) {
      setOpenError(cleanError(err))
    } finally {
      setOpeningId(undefined)
    }
  }

  /** Once the band is known, show what the date asks for. */
  async function browse(artist: ArtistMatch, q: DateQuery): Promise<void> {
    if (q.kind === 'any') {
      setStage({ kind: 'years', artist })
      return
    }
    setStage({ kind: 'searching' })
    const shows = await window.api.setlist.shows(
      artist.mbid,
      q.kind === 'day'
        ? { date: q.date }
        : { year: q.year, ...(q.kind === 'month' ? { month: q.month } : {}) }
    )
    if (shows.length === 0) {
      setStage({ kind: 'error', message: `No shows found for ${artist.name} ${describe(q)}.` })
      return
    }
    setStage({
      kind: 'list',
      artist,
      heading: `${shows.length} show${shows.length === 1 ? '' : 's'} by ${artist.name} ${describe(q)}`,
      shows
    })
  }

  async function search(e: FormEvent): Promise<void> {
    e.preventDefault()
    if (!query) return
    // A new search never carries over or opens a show: the user picks one.
    onSearch()
    setStage({ kind: 'searching' })
    setOpenedId(undefined)
    setOpenError(null)
    setCollapsed(false)
    try {
      const found = await window.api.setlist.findArtists(band.trim() || 'Grateful Dead')
      if (found.exact) await browse(found.exact, query)
      else
        setStage({
          kind: 'pick-artist',
          name: band.trim() || 'Grateful Dead',
          candidates: found.candidates,
          nextPage: found.nextPage,
          query
        })
    } catch (err) {
      setStage({ kind: 'error', message: cleanError(err) })
    }
  }

  async function moreArtists(): Promise<void> {
    if (stage.kind !== 'pick-artist' || !stage.nextPage) return
    const current = stage
    try {
      const more = await window.api.setlist.findArtists(current.name, current.nextPage)
      const seen = new Set(current.candidates.map((a) => a.mbid))
      setStage({
        ...current,
        candidates: [...current.candidates, ...more.candidates.filter((a) => !seen.has(a.mbid))],
        nextPage: more.nextPage
      })
    } catch (err) {
      setStage({ kind: 'error', message: cleanError(err) })
    }
  }

  async function pickArtist(artist: ArtistMatch, q: DateQuery): Promise<void> {
    try {
      await browse(artist, q)
    } catch (err) {
      setStage({ kind: 'error', message: cleanError(err) })
    }
  }

  const listProps = { openedId, openingId }

  return (
    <div className="show-finder">
      <form onSubmit={search} className="lookup">
        <label>
          Band
          <input
            value={band}
            onChange={(e) => setBand(e.target.value)}
            placeholder="Grateful Dead"
          />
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
        <button type="submit" className="primary" disabled={busy || !query}>
          {busy ? 'Searching…' : 'Find shows'}
        </button>
      </form>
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
        <div className="artist-picker">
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
          <button type="button" onClick={() => setCollapsed(false)}>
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
            <h2 className="list-heading">{stage.heading}</h2>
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
