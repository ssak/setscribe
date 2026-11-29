import { plural } from '../../../shared/text'
import type { AudioFileInfo } from '../../../shared/types'
import type { EditableTrack } from '../album'
import { titleMismatch } from './pairing'
import styles from './AudioExport.module.css'

interface Props {
  files: AudioFileInfo[]
  tracks: EditableTrack[]
}

/**
 * What the user should know about the pairing: how it works, a track-count
 * mismatch, and files whose current titles don't match the track beside them.
 *
 * @param props - The component's props.
 * @param props.files - The folder's files, in folder order.
 * @param props.tracks - The album's tracks, in order.
 * @returns The notes.
 */
export function PairingNotes({ files, tracks }: Props): React.JSX.Element {
  const unreadable = files.filter((f) => f.error).length
  const mismatched = files.filter((f, i) => titleMismatch(f, tracks.at(i))).length
  return (
    <>
      <p className="hint">
        Each track is written to the file beside it, in the folder’s file order. Drag tracks in the
        list below so each one sits beside its file.
      </p>

      {files.length !== tracks.length && (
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
      )}

      {mismatched > 0 && (
        <div className="warning" role="status" aria-label="Title mismatches">
          <p>
            {mismatched === 1
              ? '1 file’s current title doesn’t match the track beside it'
              : `${mismatched} files’ current titles don’t match the tracks beside them`}{' '}
            (marked ⚠). Check the order before writing.
          </p>
        </div>
      )}
    </>
  )
}
