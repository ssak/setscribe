import type { ShowSummary } from '../../shared/types'
import { plural } from '../../shared/text'
import styles from './ShowList.module.css'

interface Props {
  shows: ShowSummary[]
  /** The show currently loaded, if it's in this list. */
  openedId?: string
  /** The show being loaded right now. */
  openingId?: string
  onOpen: (show: ShowSummary) => void
}

/**
 * Describes where a show was.
 *
 * @param s - The show.
 * @returns "City, State" (or the country when there's no state).
 */
const place = (s: ShowSummary): string => [s.city, s.state ?? s.country].filter(Boolean).join(', ')

/**
 * Lists shows in date order, each with a button to open it. Shows with no
 * songs can't be opened, and every button is disabled while one is opening.
 *
 * @param props - The component's props.
 * @param props.shows - The shows, oldest first.
 * @param props.openedId - The show currently open, marked in the list.
 * @param props.openingId - The show being loaded right now.
 * @param props.onOpen - Called with the show the user chose.
 * @returns The list.
 */
export function ShowList({ shows, openedId, openingId, onOpen }: Props): React.JSX.Element {
  return (
    <ul className={styles.showList}>
      {shows.map((s) => {
        const empty = s.songCount === 0
        return (
          <li key={s.id} className={s.id === openedId ? styles.opened : ''}>
            <span className={styles.showDate}>{s.date}</span>
            <span className={styles.showWhere}>
              {s.venue || 'Unknown venue'}
              {place(s) && <span className="muted"> · {place(s)}</span>}
              {s.tour && <span className="muted small"> · {s.tour}</span>}
            </span>
            <span className={`muted small ${styles.showSongs}`}>
              {empty ? 'no songs listed' : plural(s.songCount, 'song')}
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
