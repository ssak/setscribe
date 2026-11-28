import type { ShowSummary } from '../../shared/setlist-types'

interface Props {
  shows: ShowSummary[]
  /** The show currently loaded, if it's in this list. */
  openedId?: string
  /** The show being loaded right now. */
  openingId?: string
  onOpen: (show: ShowSummary) => void
}

const place = (s: ShowSummary): string => [s.city, s.state ?? s.country].filter(Boolean).join(', ')

/** Shows in date order, each with a button to load it. */
export function ShowList({ shows, openedId, openingId, onOpen }: Props): React.JSX.Element {
  return (
    <ul className="show-list">
      {shows.map((s) => {
        const empty = s.songCount === 0
        return (
          <li key={s.id} className={s.id === openedId ? 'opened' : ''}>
            <span className="show-date">{s.date}</span>
            <span className="show-where">
              {s.venue || 'Unknown venue'}
              {place(s) && <span className="muted"> · {place(s)}</span>}
              {s.tour && <span className="muted small"> · {s.tour}</span>}
            </span>
            <span className="muted small show-songs">
              {empty ? 'no songs listed' : `${s.songCount} song${s.songCount === 1 ? '' : 's'}`}
            </span>
            <button
              type="button"
              disabled={empty || openingId !== undefined}
              aria-label={`Open ${s.date} ${s.venue}`}
              onClick={() => onOpen(s)}
            >
              {openingId === s.id ? 'Opening…' : s.id === openedId ? 'Opened' : 'Open'}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
