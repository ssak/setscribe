// The warning shown when the numbers of tracks and files differ.

import { plural } from '../../../shared/text'
import type { AudioFileInfo } from '../../../shared/types'
import type { EditableTrack } from '../album'
import styles from './PairingNotes.module.css'

interface Props {
  /** The folder's files, in folder order. */
  files: AudioFileInfo[]
  /** The album's tracks, in order. */
  tracks: EditableTrack[]
}

/**
 * Warns that the numbers of tracks and files differ, and what to do about it.
 * Render it only when they differ.
 *
 * @param props - The component's props.
 * @param props.files - The folder's files, in folder order.
 * @param props.tracks - The album's tracks, in order.
 * @returns The notes.
 */
export function PairingNotes({ files, tracks }: Props): React.JSX.Element {
  const unreadable = files.filter((file) => file.error).length
  return (
    <div className={styles.notes}>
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
      </div>
    </div>
  )
}
