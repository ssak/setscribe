// A list of shows in date order, each with an Open button.

import { describePlace } from '../../../shared/album-title'
import type { ShowSummary } from '../../../shared/types'
import { SOURCE_NAMES, sourceOf } from './catalog'
import { plural } from '../../../shared/text'
import styles from './ShowList.module.css'

/** The show holding the folder's own recording, found on etree by its shnid. */
export interface ExactShow {
  /** The show's id, "etree-<performance id>". */
  id: string
  /** The recording's id on etree. */
  shnid: number
}

interface Props {
  /** The shows, oldest first. */
  shows: ShowSummary[]
  /** The show currently loaded, if it's in this list. */
  openedId?: string
  /** The show being loaded right now. */
  openingId?: string
  /** Called with the show the user chose. */
  onOpen: (show: ShowSummary) => void
  /** Labels each show with where it was found (when the list mixes sources). */
  showSource?: boolean
  /** The show holding the folder's recording: listed first, and marked. */
  exact?: ExactShow
}

/**
 * Lists shows in date order, each with a button to open it — except the show
 * holding the folder's own recording, which comes first and says so. Shows
 * with no songs can't be opened, and every button is disabled while one is
 * opening.
 *
 * @param props - The component's props.
 * @param props.shows - The shows, oldest first.
 * @param props.openedId - The show currently open, marked in the list.
 * @param props.openingId - The show being loaded right now.
 * @param props.onOpen - Called with the show the user chose.
 * @param props.showSource - Labels each show with where it was found.
 * @param props.exact - The show holding the folder's recording.
 * @returns The list.
 */
export function ShowList({
  shows,
  openedId,
  openingId,
  onOpen,
  showSource = false,
  exact
}: Props): React.JSX.Element {
  const isExact = (show: ShowSummary): boolean =>
    sourceOf(show) === 'etree' && show.id === exact?.id
  const ordered = [...shows.filter(isExact), ...shows.filter((show) => !isExact(show))]
  return (
    <ul className={styles.showList}>
      {ordered.map((show) => {
        const empty = show.songCount === 0
        const place = describePlace(show)
        return (
          <li
            key={`${sourceOf(show)}:${show.id}`}
            className={show.id === openedId ? styles.opened : ''}
          >
            <span className={styles.showDate}>{show.date}</span>
            <span className={styles.showWhere}>
              {show.venue || 'Unknown venue'}
              {place && <span className="muted"> · {place}</span>}
              {show.tour && <span className="muted small"> · {show.tour}</span>}
              {showSource && <span className={styles.source}>{SOURCE_NAMES[sourceOf(show)]}</span>}
              {isExact(show) && (
                <span className={styles.exact}>Your recording · shnid {exact!.shnid}</span>
              )}
            </span>
            <span className={`muted small ${styles.showSongs}`}>
              {empty ? 'no songs listed' : plural(show.songCount, 'song')}
            </span>
            <button
              type="button"
              disabled={empty || openingId !== undefined}
              aria-label={`Open ${show.date} ${show.venue}`}
              onClick={() => onOpen(show)}
            >
              {openingId === show.id ? 'Opening…' : show.id === openedId ? 'Opened' : 'Open'}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
