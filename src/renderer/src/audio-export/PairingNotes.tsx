import { plural } from '../../../shared/text'
import type { AudioFileInfo } from '../../../shared/types'
import type { EditableTrack } from '../album'
import { titleMismatch } from './pairing'
import styles from './PairingNotes.module.css'

interface Props {
  files: AudioFileInfo[]
  tracks: EditableTrack[]
  /** What can be done about it (the line-up offer), shown with the first note. */
  action?: React.ReactNode
}

/**
 * What the user should know about the pairing: a track-count mismatch, and
 * files whose current titles don't match the track beside them. The action
 * (e.g. "Line up by titles") sits in the first note, or on its own if there's
 * nothing to warn about.
 *
 * @param props - The component's props.
 * @param props.files - The folder's files, in folder order.
 * @param props.tracks - The album's tracks, in order.
 * @param props.action - What can be done about it, if anything.
 * @returns The notes.
 */
export function PairingNotes({ files, tracks, action }: Props): React.JSX.Element {
  const unreadable = files.filter((f) => f.error).length
  const mismatched = files.filter((f, i) => titleMismatch(f, tracks.at(i))).length
  const countWrong = files.length !== tracks.length
  return (
    <div className={styles.notes}>
      {countWrong && (
        <div
          className={`warning ${styles.countMismatch}`}
          role="alert"
          aria-label="Track count mismatch"
        >
          <p>
            <strong>Track count doesn’t match:</strong> the setlist has{' '}
            {plural(tracks.length, 'track')} but the folder has {plural(files.length, 'audio file')}
            {unreadable > 0 && ` (${unreadable} can’t be read)`}.
          </p>
          <p>
            {files.length > tracks.length
              ? 'Add tracks for the extra files (for example tuning or crowd noise), or leave them untagged.'
              : 'Delete the extra tracks, or check whether files are missing from the folder.'}
          </p>
          {action}
        </div>
      )}

      {mismatched > 0 && (
        <div className="warning" role="status" aria-label="Title mismatches">
          <p>
            {mismatched === 1
              ? '1 file’s current title doesn’t match the track beside it'
              : `${mismatched} files’ current titles don’t match the tracks beside them`}{' '}
            (marked ⚠). Check the order before writing.
          </p>
          {!countWrong && action}
        </div>
      )}

      {!countWrong && mismatched === 0 && action}
    </div>
  )
}
