import type { AudioFileInfo } from '../../../shared/types'
import type { EditableTrack } from '../album'
import { FileSummary, type FilePlayback } from './FileSummary'
import { titleMismatch } from './pairing'
import styles from './FileCell.module.css'

interface Props {
  /** The file in this row's position, if the folder has that many. */
  file?: AudioFileInfo
  /** The track beside it, if any, to compare titles with. */
  track?: EditableTrack
  playback: FilePlayback
}

/**
 * The cell on the left of a track row: the folder's file in the same
 * position, its title flagged when it names a different song from the track.
 *
 * @param props - The component's props.
 * @param props.file - The file in this position, if any.
 * @param props.track - The track beside it, if any.
 * @param props.playback - What's playing, and how to play this file.
 * @returns A table cell.
 */
export function FileCell({ file, track, playback }: Props): React.JSX.Element {
  if (!file) {
    return <td className={`${styles.file} muted small`}>No file in this position</td>
  }
  const mismatch = titleMismatch(file, track)
  return (
    <td className={`${styles.file} ${mismatch ? styles.mismatch : ''}`}>
      <FileSummary file={file} playback={playback} mismatch={mismatch} />
    </td>
  )
}
