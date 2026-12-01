import { describePlace } from '../../../shared/album-title'
import type { LookupResult } from '../../../shared/types'
import { describeTrackCount, type EditableAlbum } from '../album'
import { SearchIcon, TagIcon } from '../icons'
import styles from './SourceBar.module.css'

/** Where the new tags came from. */
export type TagSource = 'files' | 'setlist' | 'text'

/**
 * Tells where a show's tags came from.
 *
 * @param result - The show, as it was opened.
 * @returns setlist.fm, a text file, or the files' own tags.
 */
export function sourceOf(result: LookupResult): TagSource {
  if (result.fromText !== undefined) return 'text'
  return result.fromFolder !== undefined ? 'files' : 'setlist'
}

interface Props {
  result: LookupResult
  album: EditableAlbum
  /** What a setlist.fm search would start with, e.g. "Grateful Dead · 1977-05-08". */
  searchHint?: string
  /** The text file that would be selected first, e.g. "gd77-05-08.txt lists 20 tracks". */
  textHint?: string
  onSearch: () => void
  onText: () => void
  onManual: () => void
  /** Line up by titles, and its undo. */
  lineUp?: React.ReactNode
  /** Why the last choice couldn't be used. */
  warning?: string
  disabled?: boolean
}

/**
 * Where the new tags come from. While they're the files' own (tagging by
 * hand), three choices: search setlist.fm, open a text file, or keep tagging
 * by hand. Once a show or text file is used, one line says which, with Line
 * up by titles and a menu to change the source.
 *
 * @param props - The component's props.
 * @param props.result - The show, as it was opened.
 * @param props.album - The album being edited.
 * @param props.searchHint - What a search would start with.
 * @param props.textHint - The text file that would be selected first.
 * @param props.onSearch - Opens the setlist.fm search.
 * @param props.onText - Asks for a setlist text file.
 * @param props.onManual - Goes back to the files' own tags.
 * @param props.lineUp - Line up by titles, and its undo.
 * @param props.warning - Why the last choice couldn't be used.
 * @param props.disabled - Blocks the choices (while writing).
 * @returns The source bar.
 */
export function SourceBar({
  result,
  album,
  searchHint,
  textHint,
  onSearch,
  onText,
  onManual,
  lineUp,
  warning,
  disabled = false
}: Props): React.JSX.Element {
  const source = sourceOf(result)
  const warningNote = warning && (
    <p className="warning" role="alert">
      {warning}
    </p>
  )

  if (source === 'files') {
    return (
      <section aria-label="Where the new tags come from" className={styles.source}>
        <h2>Where should the new tags come from?</h2>
        <div className={styles.cards}>
          <button type="button" className={styles.card} disabled={disabled} onClick={onSearch}>
            <SearchIcon />
            <span>
              <strong>Search setlist.fm</strong>
              <span className="muted small">
                {searchHint ?? 'Find the show by band and date.'} Nothing is searched until you ask.
              </span>
            </span>
          </button>
          <button type="button" className={styles.card} disabled={disabled} onClick={onText}>
            <TextIcon />
            <span>
              <strong>Open text file</strong>
              <span className="muted small">
                {textHint ?? 'Read the setlist from a text file kept with the recording.'}
              </span>
            </span>
          </button>
          <button
            type="button"
            className={`${styles.card} ${styles.current}`}
            disabled={disabled}
            aria-pressed
            onClick={onManual}
          >
            <TagIcon />
            <span>
              <strong>Tag manually</strong>
              <span className="muted small">Start from the tags below and type over them.</span>
            </span>
          </button>
        </div>
        {lineUp}
        {warningNote}
      </section>
    )
  }

  const place = [result.show.venue, describePlace(result.show)].filter(Boolean).join(' · ')
  return (
    <section aria-label="Where the new tags come from" className={styles.source}>
      <div className={styles.line}>
        <span className={styles.chip}>{source === 'text' ? 'Text file' : 'setlist.fm'}</span>
        <span className={styles.about}>
          <strong>
            {[album.artist, album.date].filter((s) => s.trim()).join(' · ') || 'Unknown show'}
          </strong>
          <span className="muted small">
            {[
              place,
              describeTrackCount(album.tracks),
              source === 'text' && `from ${result.fromText}`
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
        <details className={styles.change}>
          <summary>Change source</summary>
          <div className={styles.menu}>
            <button type="button" disabled={disabled} onClick={onSearch}>
              Search setlist.fm
            </button>
            <button type="button" disabled={disabled} onClick={onText}>
              Open text file
            </button>
            <button type="button" disabled={disabled} onClick={onManual}>
              Tag manually (the files’ own tags)
            </button>
          </div>
        </details>
      </div>
      {lineUp}
      {warningNote}
    </section>
  )
}

/**
 * A page with lines of text, for the text-file choice.
 *
 * @returns The icon, hidden from screen readers.
 */
function TextIcon(): React.JSX.Element {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
      <path d="M14 3v6h6M8 13h8M8 17h5" />
    </svg>
  )
}
