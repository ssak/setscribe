import type { AudioFileInfo } from '../../../shared/types'
import { FileCells, type FilePlayback } from './FileCells'
import styles from './FolderFiles.module.css'

interface Props {
  files: AudioFileInfo[]
  playback: FilePlayback
}

/**
 * The chosen folder's files, before a show is open: each with a play button,
 * its format and number, and its current title, so they can be listened to
 * while the show is found.
 *
 * @param props - The component's props.
 * @param props.files - The folder's files, in folder order.
 * @param props.playback - What's playing, and how to play a file.
 * @returns The list.
 */
export function FolderFiles({ files, playback }: Props): React.JSX.Element {
  return (
    <div className={styles.scroll}>
      <table aria-label="Folder files" className={styles.files}>
        <thead>
          <tr>
            <th>Your file</th>
            <th>Its current title</th>
          </tr>
        </thead>
        <tbody>
          {files.map((f) => (
            <tr key={f.name} className={playback.file === f.name ? styles.playing : ''}>
              <FileCells file={f} playback={playback} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
