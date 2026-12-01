import { describePlace } from '../../shared/album-title'
import { MONTH_NAMES } from '../../shared/dates'
import type { ShowInfo } from '../../shared/types'
import styles from './ShowHero.module.css'

/**
 * Splits a date for the ticket stub.
 *
 * @param date - yyyy-mm-dd, yyyy-mm or yyyy (anything else is shown as it is).
 * @returns The month's short name and the day, where known, and the year (or the raw text).
 */
export function stubDate(date: string): { month?: string; day?: string; year: string } {
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(date.trim())
  if (!m) return { year: date.trim() }
  const month = m[2] ? MONTH_NAMES[Number(m[2]) - 1]?.slice(0, 3).toUpperCase() : undefined
  return { year: m[1], month, day: m[3] }
}

interface Props {
  /** The show as setlist.fm described it (venue and place). */
  show: ShowInfo
  /** The folder's name, when the files' own tags are being edited without a show. */
  fromFolder?: string
  /** The text file the setlist was read from, if it was. */
  fromText?: string
  /** The artist and date as edited. */
  artist: string
  date: string
  /** The album title as edited; empty until one is chosen. */
  title: string
  /** e.g. "12 songs · 1 other track". */
  trackCount: string
  /** Goes back to finding a show, keeping this one open. */
  onChangeShow: () => void
}

/**
 * The open show as a ticket: the date on the stub, then the band, the album
 * title, and the venue and place, with a button to go back to the search.
 *
 * @param props - The component's props.
 * @param props.show - The show as setlist.fm described it.
 * @param props.fromFolder - The folder's name, when there's no show.
 * @param props.fromText - The text file the setlist came from, if it did.
 * @param props.artist - The artist, as edited.
 * @param props.date - The date, as edited.
 * @param props.title - The album title, as edited.
 * @param props.trackCount - How many tracks there are.
 * @param props.onChangeShow - Called when "Change show" is clicked.
 * @returns The heading.
 */
export function ShowHero({
  show,
  fromFolder,
  fromText,
  artist,
  date,
  title,
  trackCount,
  onChangeShow
}: Props): React.JSX.Element {
  const stub = stubDate(date)
  return (
    <section className={styles.hero} aria-label="Open show">
      <div className={styles.stub} aria-hidden="true">
        {stub.month && <span className={styles.month}>{stub.month}</span>}
        {stub.day && <span className={styles.day}>{stub.day}</span>}
        <span className={stub.day ? styles.year : styles.day}>{stub.year}</span>
      </div>
      <div className={styles.body}>
        <div className={styles.top}>
          <div className={styles.text}>
            <span className={styles.artist}>{artist}</span>
            {title.trim() ? <h2>{title}</h2> : <h2 className="muted">No album title yet</h2>}
            <span className="muted">
              {fromText !== undefined
                ? [show.venue, describePlace(show), `from ${fromText}`].filter(Boolean).join(' · ')
                : fromFolder !== undefined
                  ? `From the files in ${fromFolder}`
                  : [show.venue, describePlace(show)].filter(Boolean).join(' · ')}
            </span>
            <span className={styles.count}>{trackCount}</span>
          </div>
          <button type="button" className={styles.change} onClick={onChangeShow}>
            {fromFolder !== undefined ? 'Find the show' : 'Change show'}
          </button>
        </div>
      </div>
    </section>
  )
}
