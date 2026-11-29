import type { AudioFileInfo } from '../../../shared/types'
import { FileSummary, type FilePlayback } from './FileSummary'
import styles from './FolderFiles.module.css'

interface Props {
  files: AudioFileInfo[]
  playback: FilePlayback
}

/**
 * The chosen folder's files, before a show is open, as a narrow list for the
 * sidebar, so they can be listened to while the show is found.
 *
 * @param props - The component's props.
 * @param props.files - The folder's files, in folder order.
 * @param props.playback - What's playing, and how to play a file.
 * @returns The list.
 */
export function FolderFiles({ files, playback }: Props): React.JSX.Element {
  return (
    <table aria-label="Folder files" className={styles.files}>
      <thead className="visually-hidden">
        <tr>
          <th>File</th>
        </tr>
      </thead>
      <tbody>
        {files.map((f) => (
          <tr key={f.name} className={playback.file === f.name ? styles.playing : ''}>
            <td>
              <FileSummary file={f} playback={playback} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
