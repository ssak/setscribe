import type { AudioFileInfo } from '../../../shared/types'
import { FileSummary, type FilePlayback } from './FileSummary'
import styles from './FileCell.module.css'

interface Props {
  /** The file in this row's position, if the folder has that many. */
  file?: AudioFileInfo
  playback: FilePlayback
}

/**
 * The cell on the left of a track row: the folder's file in the same position.
 *
 * @param props - The component's props.
 * @param props.file - The file in this position, if any.
 * @param props.playback - What's playing, and how to play this file.
 * @returns A table cell.
 */
export function FileCell({ file, playback }: Props): React.JSX.Element {
  if (!file) {
    return <td className={`${styles.file} muted small`}>No file in this position</td>
  }
  return (
    <td className={styles.file}>
      <FileSummary file={file} playback={playback} />
    </td>
  )
}
