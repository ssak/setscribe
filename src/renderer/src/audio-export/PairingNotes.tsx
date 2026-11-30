import { plural } from '../../../shared/text'
import type { AudioFileInfo } from '../../../shared/types'
import type { EditableTrack } from '../album'
import styles from './PairingNotes.module.css'

interface Props {
  files: AudioFileInfo[]
  tracks: EditableTrack[]
  /** What can be done about it (the line-up offer), shown with the first note. */
  action?: React.ReactNode
}

/**
 * What the user should know about the pairing: a track-count mismatch. The
 * action (e.g. "Line up by titles") sits in that note, or on its own if
 * there's nothing to warn about.
 *
 * @param props - The component's props.
 * @param props.files - The folder's files, in folder order.
 * @param props.tracks - The album's tracks, in order.
 * @param props.action - What can be done about it, if anything.
 * @returns The notes.
 */
export function PairingNotes({ files, tracks, action }: Props): React.JSX.Element {
  const unreadable = files.filter((f) => f.error).length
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

      {!countWrong && action}
    </div>
  )
}
